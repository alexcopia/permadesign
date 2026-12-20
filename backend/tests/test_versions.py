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


def test_ouvrir_une_version_en_lecture(terrain):
    api, h, t = terrain
    a = api.post(f"/terrains/{t['id']}/scenarios", json={"nom": "A"}, headers=h).json()
    e1 = _element(api, h, a["id"], 1)
    e2 = _element(api, h, a["id"], 9)
    api.post(f"/scenarios/{a['id']}/verrou/acquerir", headers=h)
    api.post(
        f"/scenarios/{a['id']}/flux",
        json={"type_flux_libre": "eau", "source_id": e1["id"], "destination_id": e2["id"]},
        headers=h,
    )
    api.post(f"/scenarios/{a['id']}/verrou/liberer", headers=h)
    v = api.post(f"/scenarios/{a['id']}/versions", json={"nom": "APS"}, headers=h).json()
    # Le scénario évolue ensuite : élément déplacé, renommage, nouvel élément.
    api.post(f"/scenarios/{a['id']}/verrou/acquerir", headers=h)
    api.put(f"/elements/{e1['id']}", json={"geometrie": {"type": "point", "x": 50, "y": 0}}, headers=h)
    api.post(f"/scenarios/{a['id']}/verrou/liberer", headers=h)
    _element(api, h, a["id"], 20)
    api.put(f"/scenarios/{a['id']}", json={"nom": "A bis"}, headers=h)

    actuel = api.get(f"/scenarios/{a['id']}", headers=h).json()
    assert next(e for e in actuel["elements"] if e["id"] == e1["id"])["geometrie"]["x"] == 50
    assert actuel["version_consultee"] is None

    r = api.get(f"/scenarios/{a['id']}/versions/{v['id']}/scenario", headers=h)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["nom"] == "A" and d["mon_role"] == "viewer" and not d["je_suis_editeur"]
    assert d["version_consultee"]["version"] == "1.0"
    propres = [e for e in d["elements"] if e["scenario_id"] == a["id"]]
    assert len(propres) == 2
    assert next(e for e in propres if e["id"] == e1["id"])["geometrie"]["x"] == 1
    assert d["flux"][0]["distance"] == pytest.approx(8)
    # Lecture réservée à qui peut lire le scénario.
    autre = _auth(api, "a@x.y")
    assert api.get(f"/scenarios/{a['id']}/versions/{v['id']}/scenario", headers=autre).status_code == 403


def test_base_refuse_modification_et_suppression(session):
    """Triggers SQLite : l'immuabilité tient même en SQL direct."""
    from sqlalchemy import text
    from sqlalchemy.exc import IntegrityError

    from app.models import Scenario, Terrain

    t = Terrain(nom="T", ancrage_lat=0, ancrage_lon=0)
    session.add(t)
    session.flush()
    sc = Scenario(terrain_id=t.id, nom="S")
    session.add(sc)
    session.flush()
    session.add(VersionScenario(scenario_id=sc.id, version="1.0", nom="V", contenu={}, empreinte="x"))
    session.flush()
    for sql in ("UPDATE versions_scenario SET nom = 'autre'", "DELETE FROM versions_scenario"):
        with pytest.raises(IntegrityError, match="immuable"):
            with session.begin_nested():
                session.execute(text(sql))
    assert session.execute(text("SELECT nom FROM versions_scenario")).scalar_one() == "V"
