"""Transactions : enregistrement validé avant la réponse, et base jamais
verrouillée pendant un appel réseau. Base SQLite sur fichier : ces défauts sont
invisibles en mémoire (connexion unique partagée)."""

import asyncio

import httpx
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.adapters.altimetrie_mock import AltimetrieMock
from app.db import get_session
from app.dependencies import get_altimetrie_port
from app.main import app
from app.models import Base, Terrain, User
from app.ports.altimetrie import AltimetrieErreur
from app.services import mnt as service_mnt
from app.services import securite


@pytest.fixture
def base(tmp_path):
    # Attente courte : un verrou tenu par une autre requête échoue tout de suite.
    engine = create_engine(
        f"sqlite:///{tmp_path}/test.db", connect_args={"check_same_thread": False, "timeout": 0.2}
    )
    Base.metadata.create_all(engine)
    fabrique = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    with fabrique() as s:
        s.add(User(email="u@x.y", nom="U", mot_de_passe_hash="-"))
        s.commit()
    yield fabrique
    app.dependency_overrides.clear()
    engine.dispose()


def _brancher(fabrique, avant_commit=lambda: None):
    def override():
        s = fabrique()
        try:
            yield s
            avant_commit()
            s.commit()
        except Exception:
            s.rollback()
            raise
        finally:
            s.close()

    app.dependency_overrides[get_session] = override


def _client(application=app):
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=application, raise_app_exceptions=False),
        base_url="http://test",
        headers={"Authorization": f"Bearer {securite.creer_token(1, 0)}"},
    )


TERRAIN = {"nom": "T", "ancrage_lat": 47.0, "ancrage_lon": -0.8}


def test_commit_avant_la_reponse(base):
    journal = []
    _brancher(base, avant_commit=lambda: journal.append("commit"))

    async def espion(scope, receive, send):
        async def envoyer(message):
            if message["type"] == "http.response.start":
                journal.append("réponse")
            await send(message)

        await app(scope, receive, envoyer)

    async def scenario():
        async with _client(espion) as c:
            assert (await c.put("/auth/me", json={"nom": "V"})).status_code == 200

    asyncio.run(scenario())
    assert journal == ["commit", "réponse"]


def test_commit_en_echec_n_est_pas_annonce_comme_reussi(base):
    def echouer():
        raise RuntimeError("disque plein")

    _brancher(base, avant_commit=echouer)

    async def scenario():
        async with _client() as c:
            assert (await c.put("/auth/me", json={"nom": "V"})).status_code == 500

    asyncio.run(scenario())
    with base() as s:
        assert s.get(User, 1).nom == "U"


def test_une_seule_session_par_requete(base):
    # Portée identique partout : sinon FastAPI ouvre deux sessions distinctes.
    ouvertures = []
    _brancher(base, avant_commit=lambda: ouvertures.append(1))

    async def scenario():
        async with _client() as c:
            assert (await c.get("/terrains")).status_code == 200

    asyncio.run(scenario())
    assert len(ouvertures) == 1


class AltimetrieEnAttente(AltimetrieMock):
    """Fournisseur suspendu jusqu'à `liberer` : simule un IGN lent."""

    def __init__(self):
        self.appele, self.liberer = asyncio.Event(), asyncio.Event()

    async def grille(self, *args, **kwargs):
        self.appele.set()
        await self.liberer.wait()
        return await super().grille(*args, **kwargs)


@pytest.mark.parametrize("operation", ["creation", "limites", "reimport"])
def test_ecriture_possible_pendant_l_import_du_relief(base, operation):
    _brancher(base)
    app.dependency_overrides[get_altimetrie_port] = AltimetrieMock

    async def scenario():
        async with _client() as c:
            tid = (await c.post("/terrains", json=TERRAIN)).json()["id"]
            port = AltimetrieEnAttente()
            app.dependency_overrides[get_altimetrie_port] = lambda: port
            requete = {
                "creation": lambda: c.post("/terrains", json=TERRAIN),
                "limites": lambda: c.put(
                    f"/terrains/{tid}/limites", json={"contour": [[0, 0], [30, 0], [30, 30]]}
                ),
                "reimport": lambda: c.post(f"/terrains/{tid}/mnt"),
            }[operation]
            en_cours = asyncio.create_task(requete())
            await asyncio.wait_for(port.appele.wait(), 5)
            pendant = await c.put("/auth/me", json={"nom": "Pendant"})
            port.liberer.set()
            assert pendant.status_code == 200, pendant.text
            assert (await en_cours).is_success

    asyncio.run(scenario())


def test_relief_perime_non_enregistre(base):
    """Limites modifiées pendant l'appel : le relief reçu, calculé pour l'ancienne
    emprise, n'écrase pas l'état courant."""
    with base() as s:
        s.add(Terrain(nom="T", ancrage_lat=47.0, ancrage_lon=-0.8))
        s.commit()

    async def scenario():
        port = AltimetrieEnAttente()
        with base() as s, base() as autre:
            import_ = asyncio.create_task(
                service_mnt.importer_mnt(s, s.scalars(select(Terrain)).one(), port)
            )
            await port.appele.wait()
            autre.scalars(select(Terrain)).one().ancrage_lat = 48.0
            autre.commit()
            port.liberer.set()
            with pytest.raises(AltimetrieErreur, match="modifié"):
                await import_

    asyncio.run(scenario())
    with base() as s:
        assert s.scalars(select(Terrain)).one().mnt is None
