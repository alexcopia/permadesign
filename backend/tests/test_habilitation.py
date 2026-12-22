from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db import get_session
from app.main import app
from app.models import Base, PartageScenario, Scenario, Terrain, User, maintenant
from app.schemas.auth import RegisterRequest
from app.seed import seed_catalogue
from app.services import permissions, securite, utilisateurs, verrou
from app.services.erreurs import ValidationMetierError


# --- Tests de service (unitaires) --------------------------------------------

def _user(session, email="a@b.c", nom="A") -> User:
    u = User(email=email, nom=nom, mot_de_passe_hash=securite.hacher("motdepasse"))
    session.add(u)
    session.flush()
    return u


def _scenario(session, owner) -> Scenario:
    t = Terrain(nom="T", ancrage_lat=0, ancrage_lon=0, owner_id=owner.id)
    session.add(t)
    session.flush()
    s = Scenario(terrain_id=t.id, nom="S", owner_id=owner.id)
    session.add(s)
    session.flush()
    return s


def test_hash_et_token():
    empreinte = securite.hacher("secret123")
    assert securite.verifier("secret123", empreinte)
    assert not securite.verifier("mauvais", empreinte)
    assert securite.decoder_token(securite.creer_token(42, 3)) == (42, 3)
    assert securite.decoder_token("bidon") is None


def test_creer_et_authentifier(session):
    u = utilisateurs.creer(
        session, RegisterRequest(email="X@Y.Z", mot_de_passe="motdepasse", nom="X")
    )
    assert u.email == "x@y.z"
    assert utilisateurs.authentifier(session, "x@y.z", "motdepasse").id == u.id
    assert utilisateurs.authentifier(session, "x@y.z", "faux") is None
    with pytest.raises(ValidationMetierError):
        utilisateurs.creer(
            session, RegisterRequest(email="x@y.z", mot_de_passe="autremotdepasse", nom="dup")
        )


def test_role_effectif(session):
    prop = _user(session, "prop@x.y")
    autre = _user(session, "autre@x.y")
    s = _scenario(session, prop)
    assert permissions.role_effectif(session, s, prop) == "owner"
    assert permissions.role_effectif(session, s, autre) is None
    session.add(PartageScenario(scenario_id=s.id, user_id=autre.id, role="viewer"))
    session.flush()
    assert permissions.role_effectif(session, s, autre) == "viewer"
    s.visibilite = "public"
    session.flush()
    tiers = _user(session, "tiers@x.y")
    assert permissions.role_effectif(session, s, tiers) == "viewer"


def test_verrou_acquisition_et_preemption(session):
    prop = _user(session, "p@x.y")
    editeur = _user(session, "e@x.y")
    s = _scenario(session, prop)
    assert verrou.acquerir(session, s, editeur, est_proprietaire=False)["accorde"]
    assert verrou.detient(s, editeur)
    autre = _user(session, "a2@x.y")
    assert not verrou.acquerir(session, s, autre, est_proprietaire=False)["accorde"]
    assert verrou.detient(s, editeur)
    # Préemption par le propriétaire.
    assert verrou.acquerir(session, s, prop, est_proprietaire=True)["accorde"]
    assert verrou.detient(s, prop)
    assert not verrou.detient(s, editeur)
    assert not verrou.battre(session, s, editeur)["detenu"]


def test_verrou_perime_repris(session):
    prop = _user(session, "p2@x.y")
    editeur = _user(session, "e2@x.y")
    s = _scenario(session, prop)
    verrou.acquerir(session, s, editeur, est_proprietaire=False)
    s.verrou_battement = maintenant() - timedelta(seconds=120)
    session.flush()
    autre = _user(session, "a3@x.y")
    assert verrou.acquerir(session, s, autre, est_proprietaire=False)["accorde"]


# --- Tests d'API (bout en bout, gardes HTTP) ---------------------------------

@pytest.fixture
def api():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    with factory() as s:
        seed_catalogue(s)
        s.commit()

    def override():
        s = factory()
        try:
            yield s
            s.commit()
        except Exception:
            s.rollback()
            raise
        finally:
            s.close()

    app.dependency_overrides[get_session] = override
    yield TestClient(app)
    app.dependency_overrides.clear()


def _token(api, email, nom="U"):
    r = api.post("/auth/register", json={"email": email, "mot_de_passe": "motdepasse", "nom": nom})
    assert r.status_code == 201, r.text
    return r.json()["token"]


def _auth(token):
    return {"Authorization": f"Bearer {token}"}


def test_connexion_obligatoire(api):
    assert api.get("/terrains").status_code == 401


def test_partage_verrou_et_preemption(api):
    prop = _token(api, "owner@x.y", "Owner")
    # Terrain + scénario possédés.
    t = api.post(
        "/terrains", json={"nom": "T", "ancrage_lat": 47.0, "ancrage_lon": -0.8}, headers=_auth(prop)
    ).json()
    sc = api.post(
        f"/terrains/{t['id']}/scenarios", json={"nom": "S"}, headers=_auth(prop)
    ).json()
    sid = sc["id"]

    # Un tiers sans droit : 403 en lecture.
    tiers = _token(api, "tiers@x.y", "Tiers")
    assert api.get(f"/scenarios/{sid}", headers=_auth(tiers)).status_code == 403

    # Partage en éditeur au collaborateur.
    collab = _token(api, "collab@x.y", "Collab")
    r = api.post(
        f"/scenarios/{sid}/partages",
        json={"email": "collab@x.y", "role": "editor"},
        headers=_auth(prop),
    )
    assert r.status_code == 201, r.text

    # Le collaborateur lit (role editor) mais ne peut pas muter sans verrou.
    detail = api.get(f"/scenarios/{sid}", headers=_auth(collab)).json()
    assert detail["mon_role"] == "editor"
    sans_verrou = api.post(
        f"/scenarios/{sid}/perspectives", json={"nom": "P"}, headers=_auth(collab)
    )
    assert sans_verrou.status_code == 409

    # Acquiert le verrou puis peut muter.
    assert api.post(f"/scenarios/{sid}/verrou/acquerir", headers=_auth(collab)).json()["accorde"]
    avec_verrou = api.post(
        f"/scenarios/{sid}/perspectives", json={"nom": "P"}, headers=_auth(collab)
    )
    assert avec_verrou.status_code == 201, avec_verrou.text

    # Le propriétaire reprend la main (préemption).
    assert api.post(f"/scenarios/{sid}/verrou/acquerir", headers=_auth(prop)).json()["accorde"]
    # Le battement du collaborateur signale la perte du verrou.
    hb = api.post(f"/scenarios/{sid}/verrou/battement", headers=_auth(collab)).json()
    assert hb["detenu"] is False
    # Et sa mutation est refusée.
    refus = api.post(
        f"/scenarios/{sid}/perspectives", json={"nom": "P2"}, headers=_auth(collab)
    )
    assert refus.status_code == 409

    # Viewer public : lecture seule.
    assert (
        api.put(f"/scenarios/{sid}/visibilite", json={"visibilite": "public"}, headers=_auth(prop)).status_code
        == 200
    )
    curieux = _token(api, "curieux@x.y", "Curieux")
    vue = api.get(f"/scenarios/{sid}", headers=_auth(curieux))
    assert vue.status_code == 200 and vue.json()["mon_role"] == "viewer"
    assert (
        api.post(f"/scenarios/{sid}/verrou/acquerir", headers=_auth(curieux)).status_code == 403
    )
