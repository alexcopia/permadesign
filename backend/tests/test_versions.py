import pytest

from app.models import VersionScenario

from test_mnt import _auth, api  # noqa: F401 (fixture)

POS = {"ancrage_lat": 47.0, "ancrage_lon": -0.8}
POINT = {"type_catalogue": "element_libre", "primitive_geometrique": "point"}


def _element(api, h, sid, x):  # noqa: F811
    api.post(f"/scenarios/{sid}/verrou/acquerir", headers=h)
    r = api.post(f"/scenarios/{sid}/elements", json={**POINT, "geometrie": {"type": "point", "x": x, "y": 0}}, headers=h)
    assert r.status_code == 201, r.text
    api.post(f"/scenarios/{sid}/verrou/liberer", headers=h)
    return r.json()


@pytest.fixture
def terrain(api):  # noqa: F811
    h = _auth(api, "p@x.y")
    t = api.post("/terrains", json={"nom": "Projet", **POS}, headers=h).json()
    return api, h, t


def test_scenario_initial(terrain):
    api, h, t = terrain
    sc = api.post(f"/terrains/{t['id']}/scenarios", json={"nom": "A"}, headers=h).json()
    assert sc["description"] == "Scénario initial"
    assert sc["version_origine"] is None and sc["derniere_version"] is None


def test_derivation_avec_instantane(terrain):
    api, h, t = terrain
    a = api.post(f"/terrains/{t['id']}/scenarios", json={"nom": "A"}, headers=h).json()
    _element(api, h, a["id"], 1)
    b = api.post(f"/terrains/{t['id']}/scenarios", json={"nom": "B", "depuis_scenario_id": a["id"]}, headers=h).json()
    # Instantané d'office du parent, base de la dérivation.
    versions = api.get(f"/scenarios/{a['id']}/versions", headers=h).json()
    assert [(v["version"], v["origine"]) for v in versions] == [("1.0", "derivation")]
    assert b["version_origine"]["id"] == versions[0]["id"]
    assert b["description"] == "Dérivé de « A » v1.0"
    # Copie de l'état du parent.
    assert len(api.get(f"/scenarios/{b['id']}", headers=h).json()["elements"]) == 1
    # Parent inchangé : une seconde dérivation réutilise la même version.
    c = api.post(f"/terrains/{t['id']}/scenarios", json={"nom": "C", "depuis_scenario_id": a["id"]}, headers=h).json()
    assert c["version_origine"]["id"] == versions[0]["id"]
    # Parent modifié : nouvel instantané 1.1.
    _element(api, h, a["id"], 2)
    d = api.post(f"/scenarios/{a['id']}/dupliquer", json={"nom": "D"}, headers=h).json()
    assert d["version_origine"]["version"] == "1.1"
    assert len(api.get(f"/scenarios/{a['id']}/versions", headers=h).json()) == 2


def test_version_manuelle_immuable(terrain):
    api, h, t = terrain
    a = api.post(f"/terrains/{t['id']}/scenarios", json={"nom": "A"}, headers=h).json()
    _element(api, h, a["id"], 1)
    assert api.get(f"/scenarios/{a['id']}/versions/proposition", headers=h).json() == {
        "version": "1.0",
        "inchangee_depuis": None,
    }
    v = api.post(f"/scenarios/{a['id']}/versions", json={"nom": "APS client", "version": "1.0"}, headers=h)
    assert v.status_code == 201 and v.json()["auteur"] == "U"
    prop = api.get(f"/scenarios/{a['id']}/versions/proposition", headers=h).json()
    assert prop == {"version": "1.1", "inchangee_depuis": "1.0"}
    # Numéro déjà pris : refusé, avec une alternative.
    r = api.post(f"/scenarios/{a['id']}/versions", json={"nom": "X", "version": "1.0"}, headers=h)
    assert r.status_code == 422 and "1.1" in r.json()["detail"]
    # L'instantané ne suit pas les modifications ultérieures du scénario.
    _element(api, h, a["id"], 2)
    detail = api.get(f"/scenarios/{a['id']}/versions/{v.json()['id']}", headers=h).json()
    assert len(detail["contenu"]["elements"]) == 1
    assert api.get(f"/scenarios/{a['id']}", headers=h).json()["derniere_version"] == "1.0"


def test_version_non_modifiable(session):
    from app.models import Scenario, Terrain

    t = Terrain(nom="T", ancrage_lat=0, ancrage_lon=0)
    session.add(t)
    session.flush()
    sc = Scenario(terrain_id=t.id, nom="S")
    session.add(sc)
    session.flush()
    v = VersionScenario(scenario_id=sc.id, version="1.0", nom="V", contenu={}, empreinte="x")
    session.add(v)
    session.flush()
    v.nom = "autre"
    with pytest.raises(ValueError, match="immuable"):
        session.flush()


def test_droits_et_description(terrain):
    api, h, t = terrain
    autre = _auth(api, "a@x.y")
    a = api.post(f"/terrains/{t['id']}/scenarios", json={"nom": "A"}, headers=h).json()
    assert api.post(f"/scenarios/{a['id']}/versions", json={"nom": "V"}, headers=autre).status_code == 403
    assert api.get(f"/scenarios/{a['id']}/versions", headers=autre).status_code == 403
    r = api.put(f"/scenarios/{a['id']}", json={"description": "Variante verger"}, headers=h)
    assert r.json()["description"] == "Variante verger"
    # Scénario de départ d'un autre terrain : refusé.
    t2 = api.post("/terrains", json={"nom": "Autre", **POS}, headers=h).json()
    r = api.post(f"/terrains/{t2['id']}/scenarios", json={"nom": "B", "depuis_scenario_id": a["id"]}, headers=h)
    assert r.status_code == 422
