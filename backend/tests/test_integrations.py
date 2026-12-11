"""Intégrations externes : jetons d'application et mises à jour externes
appliquées même pendant l'édition d'un designer."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db import get_session
from app.main import app
from app.models import Base
from app.seed import seed_catalogue


@pytest.fixture
def api():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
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


def _auth(api, email):
    r = api.post("/auth/register", json={"email": email, "mot_de_passe": "motdepasse", "nom": email})
    return {"Authorization": f"Bearer {r.json()['token']}"}


def _scenario(api, h):
    t = api.post("/terrains", json={"nom": "T", "ancrage_lat": 47.6866, "ancrage_lon": -0.8724}, headers=h).json()
    return api.post(f"/terrains/{t['id']}/scenarios", json={"nom": "S"}, headers=h).json()


SYNC = {
    "systeme": "gps",
    "source": "permaguild",
    "mode": "releve_terrain",
    "elements": [
        {"reference_externe": "guild_implantation:1", "type": "guilde", "primitive": "point", "coords": [[47.6866, -0.8724]]}
    ],
}


def test_maj_externe_appliquee_pendant_l_edition(api):
    prop = _auth(api, "p@x.y")
    sc = _scenario(api, prop)
    # Le propriétaire édite (détient le verrou).
    assert api.post(f"/scenarios/{sc['id']}/verrou/acquerir", headers=prop).json()["accorde"]
    cree = api.post(f"/scenarios/{sc['id']}/integrations", json={"nom": "PermaGuild"}, headers=prop)
    assert cree.status_code == 201
    jeton = cree.json()["jeton"]
    assert jeton.startswith("pdi_") and cree.json()["prefixe"] == jeton[:10]

    r = api.post("/integrations/import", json=SYNC, headers={"X-Jeton-Integration": jeton})
    assert r.status_code == 200, r.text
    assert len(r.json()["crees"]) == 1
    # Idempotent : rejouée, la synchronisation ne crée rien.
    r2 = api.post("/integrations/import", json=SYNC, headers={"X-Jeton-Integration": jeton}).json()
    assert (len(r2["crees"]), r2["inchanges"]) == (0, 1)

    # Le designer en est notifié via l'état du verrou (toujours détenu).
    v = api.get(f"/scenarios/{sc['id']}/verrou", headers=prop).json()
    assert v["je_suis_editeur"] and v["maj_externe_resume"] == "PermaGuild : 1 créé(s)"
    assert v["maj_externe_le"] is not None
    # Jeton listé (sans le secret), avec date de dernier usage.
    jetons = api.get(f"/scenarios/{sc['id']}/integrations", headers=prop).json()
    assert len(jetons) == 1 and "jeton" not in jetons[0] and jetons[0]["dernier_usage_le"]


def test_jeton_revoque_ou_invalide(api):
    prop = _auth(api, "p@x.y")
    sc = _scenario(api, prop)
    j = api.post(f"/scenarios/{sc['id']}/integrations", json={"nom": "X"}, headers=prop).json()
    assert api.delete(f"/scenarios/{sc['id']}/integrations/{j['id']}", headers=prop).status_code == 204
    entetes = {"X-Jeton-Integration": j["jeton"]}
    assert api.post("/integrations/import", json=SYNC, headers=entetes).status_code == 401
    assert api.post("/integrations/import", json=SYNC, headers={"X-Jeton-Integration": "pdi_faux"}).status_code == 401
    assert api.post("/integrations/import", json=SYNC).status_code == 422  # en-tête manquant


def test_source_obligatoire_et_gestion_reservee_au_proprietaire(api):
    prop = _auth(api, "p@x.y")
    autre = _auth(api, "a@x.y")
    sc = _scenario(api, prop)
    assert api.post(f"/scenarios/{sc['id']}/integrations", json={"nom": "X"}, headers=autre).status_code == 403
    assert api.get(f"/scenarios/{sc['id']}/integrations", headers=autre).status_code == 403
    j = api.post(f"/scenarios/{sc['id']}/integrations", json={"nom": "X"}, headers=prop).json()
    sans_source = {**SYNC, "source": None}
    r = api.post("/integrations/import", json=sans_source, headers={"X-Jeton-Integration": j["jeton"]})
    assert r.status_code == 422 and "source" in r.json()["detail"]


def test_synchro_permaguild_sans_verrou(api):
    prop = _auth(api, "p@x.y")
    sc = _scenario(api, prop)
    # Aucun verrou détenu : la synchronisation s'applique quand même.
    r = api.post(f"/scenarios/{sc['id']}/elements/import-permaguild", headers=prop)
    assert r.status_code == 200 and len(r.json()["crees"]) == 3


def test_scenario_de_reference_api(api):
    """Un seul scénario de référence par terrain, désigné par le propriétaire du
    terrain ; seul ce scénario est exportable vers l'ERP."""
    prop = _auth(api, "p@x.y")
    sc = _scenario(api, prop)
    assert sc["est_reference"]
    variante = api.post(f"/scenarios/{sc['id']}/dupliquer", json={"nom": "V"}, headers=prop).json()
    assert not variante["est_reference"]
    r = api.post(f"/scenarios/{variante['id']}/export-erp", headers=prop)
    assert r.status_code == 422 and "référence" in r.json()["detail"]

    # Un éditeur partagé de la variante ne décide pas de la référence.
    collab = _auth(api, "c@x.y")
    api.post(f"/scenarios/{variante['id']}/partages", json={"email": "c@x.y", "role": "editor"}, headers=prop)
    assert api.put(f"/scenarios/{variante['id']}/reference", headers=collab).status_code == 403

    assert api.put(f"/scenarios/{variante['id']}/reference", headers=prop).json()["est_reference"]
    liste = api.get(f"/terrains/{sc['terrain_id']}/scenarios", headers=prop).json()
    assert [s["est_reference"] for s in liste] == [False, True]
    assert api.get(f"/scenarios/{variante['id']}", headers=prop).json()["est_reference"]
