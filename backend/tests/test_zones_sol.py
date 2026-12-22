"""Zones de sol : données du terrain, communes à ses scénarios."""

from test_annulation_suppression import api  # noqa: F401
from test_securite_api import _connecter

CARRE = {"type": "polygone", "points": [[0, 0], [8, 0], [8, 8], [0, 8]]}
ZONE = {"type_catalogue": "zone_sol", "primitive_geometrique": "polygone", "geometrie": CARRE}


def _creer(api, **attributs):
    r = api.post("/terrains/1/zones-sol", json={**ZONE, "nom": "Veine", "attributs": attributs})
    assert r.status_code == 201, r.text
    return r.json()


def _ids(api, scenario_id):
    return {e["id"] for e in api.get(f"/scenarios/{scenario_id}").json()["elements"]}


def test_commune_a_tous_les_scenarios_du_terrain(api):  # noqa: F811
    zone = _creer(api, texture="argileuse")
    assert zone["terrain_id"] == 1 and zone["scenario_id"] is None and zone["categorie_erp"] == "GNR"
    autre = api.post("/terrains/1/scenarios", json={"nom": "Variante"}).json()["id"]
    assert zone["id"] in _ids(api, 1) and zone["id"] in _ids(api, autre)
    # Une dérivation ne la copie pas.
    derive = api.post("/scenarios/1/dupliquer", json={"nom": "Dérivé"}).json()["id"]
    assert [e["type_catalogue"] for e in api.get(f"/scenarios/{derive}").json()["elements"]].count("zone_sol") == 1


def test_modifier_supprimer_restaurer(api):  # noqa: F811
    zone = _creer(api)
    chemin = f"/elements/{zone['id']}"
    r = api.put(chemin, json={"attributs": {"texture": "sableuse", "infiltration_mm_h": 12.5}})
    assert r.json()["attributs"] == {"texture": "sableuse", "infiltration_mm_h": 12.5}
    assert api.put(chemin, json={"attributs": {"texture": "volcanique"}}).status_code == 422
    assert api.delete(chemin).status_code == 204 and zone["id"] not in _ids(api, 1)
    assert api.post(f"{chemin}/restore").json()["attributs"]["texture"] == "sableuse"
    assert zone["id"] in _ids(api, 1)


def test_ni_dans_un_scenario_ni_autre_chose_sur_le_terrain(api):  # noqa: F811
    api.post("/scenarios/1/verrou/acquerir")
    assert api.post("/scenarios/1/elements", json=ZONE).status_code == 422
    r = api.post("/terrains/1/zones-sol", json={**ZONE, "type_catalogue": "zone_permacole"})
    assert r.status_code == 422
    libre = api.post("/scenarios/1/elements", json={**ZONE, "type_catalogue": "element_libre"})
    assert libre.status_code == 201
    assert api.put(f"/elements/{libre.json()['id']}", json={"type_catalogue": "zone_sol"}).status_code == 422


def test_reservee_au_proprietaire_du_terrain(api):  # noqa: F811
    """Le collaborateur édite le scénario, mais ne change pas le sol."""
    zone = _creer(api)
    jeton = _connecter(api, "collab@permacopia.fr", "collab1234").json()["token"]
    collab = {"Authorization": f"Bearer {jeton}"}
    assert api.post("/terrains/1/zones-sol", json=ZONE, headers=collab).status_code == 403
    assert api.put(f"/elements/{zone['id']}", json={"nom": "X"}, headers=collab).status_code == 403
    assert api.delete(f"/elements/{zone['id']}", headers=collab).status_code == 403
