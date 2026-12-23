"""Échelle « territoire » : terrains intégrés, éléments vus d'une carte à l'autre, ombres."""

import math

import numpy as np
import pytest
import shapely

from test_annulation_suppression import api  # noqa: F401
from test_securite_api import _inscrire

from app.models import Element, Scenario, Terrain
from app.schemas.terrain import TerrainCreate
from app.services import ombres, terrains
from app.services.reperes import decimales_grille, grille_vers_local, local_vers_gps
from app.services.terrains_integres import contour_grille, transposer

LAT0, LON0 = 47.6866, -0.8724  # ancrage du terrain de démonstration


def _carre_gps(demi_m, est=0.0, nord=0.0):
    coins = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    return [list(local_vers_gps(est + x * demi_m, nord + y * demi_m, LAT0, LON0)) for x, y in coins]


def _territoire(api, demi_m=1000, nom="Commune", **plus):
    r = api.post("/terrains", json={"nom": nom, "echelle": "territoire", "contour_gps": _carre_gps(demi_m), **plus})
    assert r.status_code == 201, r.text
    return r.json()


def _carte(api, territoire):
    """Scénario du territoire, stylo en main."""
    sid = api.post(f"/terrains/{territoire['id']}/scenarios", json={"nom": "Carte"}).json()["id"]
    assert api.post(f"/scenarios/{sid}/verrou/acquerir").status_code == 200
    return sid


def _boites(api, sid):
    return [e for e in api.get(f"/scenarios/{sid}").json()["elements"] if e["type_catalogue"] == "terrain_integre"]


def _poser(api, sid, type_, geometrie, **plus):
    corps = {"type_catalogue": type_, "primitive_geometrique": geometrie["type"], "geometrie": geometrie, **plus}
    return api.post(f"/scenarios/{sid}/elements", json=corps)


def _grille_territoire(api, territoire_id, points_terrain):
    """Points de la grille du terrain 1 → grille du territoire."""
    t, c = api.get("/terrains/1").json(), api.get(f"/terrains/{territoire_id}").json()
    champs = ("ancrage_lat", "ancrage_lon", "taille_cellule_m", "rotation_deg")
    de, vers = (Terrain(**{k: x[k] for k in champs}) for x in (t, c))
    return [list(p) for p in transposer(shapely.LineString(points_terrain), de, vers).coords]


# --- Création ------------------------------------------------------------------------


@pytest.mark.parametrize("etendue,cellule", [(40, 1), (300, 10), (2000, 50), (4900, 100)])
def test_cellule_selon_l_etendue(etendue, cellule):
    assert terrains.taille_cellule_territoire([tuple(p) for p in _carre_gps(etendue / 2)]) == cellule


def test_territoire_delimite_par_un_contour(api):  # noqa: F811
    assert _territoire(api)["echelle"] == "territoire"
    sans = {"nom": "T", "echelle": "territoire", "ancrage_lat": LAT0, "ancrage_lon": LON0}
    assert api.post("/terrains", json=sans).status_code == 422
    assert api.get("/terrains/1").json()["echelle"] == "terrain"


def test_precision_au_centimetre_quelle_que_soit_la_cellule():
    for cellule in (0.4, 1, 5, 20, 50):
        assert cellule * 10 ** -decimales_grille(cellule) <= 0.01


# --- Intégration -----------------------------------------------------------------------


def test_candidats_puis_integration(api):  # noqa: F811
    loin = api.post("/terrains", json={"nom": "Loin", "contour_gps": _carre_gps(50, est=5000)}).json()
    bord = api.post("/terrains", json={"nom": "Bord", "contour_gps": _carre_gps(50, est=1000)}).json()
    t = _territoire(api)
    chemin = f"/terrains/{t['id']}/terrains-candidats"
    candidats = {c["id"]: c for c in api.get(chemin).json()}
    assert loin["id"] not in candidats and t["id"] not in candidats
    assert candidats[1]["entier"] and not candidats[1]["integre"]
    assert not candidats[bord["id"]]["entier"] and candidats[bord["id"]]["part_incluse"] == pytest.approx(0.5, abs=0.02)

    r = api.post(f"/terrains/{t['id']}/terrains-integres", json={"terrain_ids": [1, 1]})
    assert r.status_code == 200 and [c["id"] for c in r.json() if c["integre"]] == [1]
    # À nouveau : sans effet.
    api.post(f"/terrains/{t['id']}/terrains-integres", json={"terrain_ids": [1]})
    sid = _carte(api, t)
    [boite] = _boites(api, sid)
    terrain = api.get("/terrains/1").json()
    assert boite["nom"] == terrain["nom"] and boite["attributs"]["code"] == terrain["code"]
    # Même surface au sol, au même endroit.
    aire = shapely.Polygon(boite["geometrie"]["points"]).area * t["taille_cellule_m"] ** 2
    assert aire == pytest.approx(shapely.Polygon(terrain["contour"]).area * 0.4**2, rel=0.01)
    assert [x["id"] for x in api.get("/terrains/1/territoires").json()] == [t["id"]]
    # Commun à tous les scénarios du territoire.
    autre = api.post(f"/scenarios/{sid}/dupliquer", json={"nom": "B"}).json()["id"]
    assert len(_boites(api, autre)) == 1

    pour = lambda ids: api.post(f"/terrains/{t['id']}/terrains-integres", json={"terrain_ids": ids}).status_code  # noqa: E731
    assert pour([loin["id"]]) == 422 and pour([t["id"]]) == 422 and pour([999]) == 422
    assert api.post("/terrains/1/terrains-integres", json={"terrain_ids": [bord["id"]]}).status_code == 422


def test_la_boite_suit_le_terrain(api):  # noqa: F811
    t = _territoire(api)
    api.post(f"/terrains/{t['id']}/terrains-integres", json={"terrain_ids": [1]})
    sid = _carte(api, t)
    [avant] = _boites(api, sid)
    contour = [[-3, -3], [40, -3], [40, 30], [-3, 30]]
    api.put("/terrains/1", json={"nom": "Renommé"})
    api.put("/terrains/1/limites", json={"contour": contour, "translation_est_m": 100})
    [apres] = _boites(api, sid)
    assert apres["id"] == avant["id"] and apres["nom"] == "Renommé"
    attendu = _grille_territoire(api, t["id"], contour)
    assert np.allclose(sorted(apres["geometrie"]["points"]), sorted(attendu), atol=0.001)
    # Le repère du territoire change : la boîte reste au même endroit du sol.
    api.put(f"/terrains/{t['id']}", json={"rotation_deg": 30, "taille_cellule_m": 20})
    [tournee] = _boites(api, sid)
    assert np.allclose(
        sorted(tournee["geometrie"]["points"]), sorted(_grille_territoire(api, t["id"], contour)), atol=0.001
    )


def test_nom_et_limites_tenus_par_le_terrain(api):  # noqa: F811
    t = _territoire(api)
    api.post(f"/terrains/{t['id']}/terrains-integres", json={"terrain_ids": [1]})
    [boite] = _boites(api, _carte(api, t))
    chemin = f"/elements/{boite['id']}"
    assert api.put(chemin, json={"nom": "Autre"}).status_code == 422
    assert api.put(chemin, json={"geometrie": boite["geometrie"]}).status_code == 422
    connecteurs = [{"ressource": "fumier", "sens": "surplus", "quantite": 12, "unite": "t", "periode": "an"}]
    r = api.put(chemin, json={"attributs": {"terrain_id": 999, "code": "X", "connecteurs": connecteurs}})
    assert r.json()["attributs"] == {"terrain_id": 1, "code": boite["attributs"]["code"], "connecteurs": connecteurs}
    for faux in ("fumier", [{"ressource": "fumier"}], [{**connecteurs[0], "sens": "don"}], [{**connecteurs[0], "x": 1}]):
        assert api.put(chemin, json={"attributs": {"connecteurs": faux}}).status_code == 422


def test_retirer_puis_reintegrer_rend_ressources_et_flux(api):  # noqa: F811
    t = _territoire(api)
    integres = f"/terrains/{t['id']}/terrains-integres"
    api.post(integres, json={"terrain_ids": [1]})
    sid = _carte(api, t)
    [boite] = _boites(api, sid)
    connecteurs = [{"ressource": "broyat", "sens": "besoin", "quantite": 5, "unite": "m³", "periode": "an"}]
    api.put(f"/elements/{boite['id']}", json={"attributs": {"connecteurs": connecteurs}})
    compost = _poser(api, sid, "plateforme_compostage", {"type": "point", "x": 3, "y": 3}).json()
    flux = {"type_flux_id": "broyat", "source_id": compost["id"], "destination_id": boite["id"], "quantite_valeur": 5}
    assert api.post(f"/scenarios/{sid}/flux", json=flux).status_code == 201
    assert api.delete(f"{integres}/1").status_code == 204 and _boites(api, sid) == []
    api.put("/terrains/1", json={"nom": "Entre-temps"})
    api.post(integres, json={"terrain_ids": [1]})
    [rendue] = _boites(api, sid)
    assert rendue["id"] == boite["id"] and rendue["attributs"]["connecteurs"] == connecteurs
    assert rendue["nom"] == "Entre-temps"
    assert api.get(f"/scenarios/{sid}").json()["flux"][0]["destination_id"] == boite["id"]


def test_droits(api):  # noqa: F811
    t = _territoire(api)
    collectivite = _inscrire(api, "mairie@x.y")
    entetes = dict(api.headers)
    # Un terrain privé n'est ni proposé, ni intégrable par qui ne peut le lire.
    api.headers.update(collectivite)
    leur = _territoire(api, nom="Leur commune")
    assert api.get(f"/terrains/{leur['id']}/terrains-candidats").json() == []
    assert api.post(f"/terrains/{leur['id']}/terrains-integres", json={"terrain_ids": [1]}).status_code == 422
    assert api.post(f"/terrains/{t['id']}/terrains-integres", json={"terrain_ids": [1]}).status_code == 403
    # Rendu public, il l'est ; son propriétaire voit le territoire et peut s'en retirer.
    api.headers.update(entetes)
    api.put("/scenarios/1/visibilite", json={"visibilite": "public"})
    api.headers.update(collectivite)
    assert api.post(f"/terrains/{leur['id']}/terrains-integres", json={"terrain_ids": [1]}).status_code == 200
    api.headers.update(entetes)
    [territoire] = api.get("/terrains/1/territoires").json()
    assert territoire["id"] == leur["id"] and not territoire["accessible"]
    assert api.delete(f"/terrains/{leur['id']}/terrains-integres/1").status_code == 204
    assert api.get("/terrains/1/territoires").json() == []


# --- Catalogue par échelle --------------------------------------------------------------


def test_types_reserves_a_une_echelle(api):  # noqa: F811
    sid = _carte(api, _territoire(api))
    carre = {"type": "polygone", "points": [[0, 0], [2, 0], [2, 2], [0, 2]]}
    assert _poser(api, sid, "secteur_incendie", carre, attributs={"alea": "Fort"}).status_code == 201
    assert _poser(api, sid, "baissiere", {"type": "ligne", "points": [[0, 0], [2, 0]]}).status_code == 201
    assert _poser(api, sid, "zone_permacole", carre).status_code == 422
    assert _poser(api, sid, "terrain_integre", carre).status_code == 422
    api.post("/scenarios/1/verrou/acquerir")
    assert _poser(api, 1, "secteur_incendie", carre).status_code == 422
    assert _poser(api, 1, "haie", {"type": "ligne", "points": [[0, 0], [2, 0]]}).status_code == 201


# --- Éléments vus d'une carte à l'autre ----------------------------------------------------


def _integre(api):
    t = _territoire(api)
    api.post(f"/terrains/{t['id']}/terrains-integres", json={"terrain_ids": [1]})
    return t, _carte(api, t)


def test_le_terrain_herite_des_elements_du_territoire(api):  # noqa: F811
    t, sid = _integre(api)
    # Un risque sur la moitié gauche du terrain, bien au-delà de ses limites.
    zone = _grille_territoire(api, t["id"], [[-500, -500], [10, -500], [10, 500], [-500, 500]])
    risque = _poser(api, sid, "secteur_inondation", {"type": "polygone", "points": zone}, nom="Crue").json()
    ailleurs = [[p[0] + 10, p[1]] for p in zone]
    _poser(api, sid, "secteur_incendie", {"type": "polygone", "points": [[p[0] + 40, p[1]] for p in ailleurs]})
    ligne = _grille_territoire(api, t["id"], [[-500, 5], [500, 5]])
    keyline = _poser(api, sid, "baissiere", {"type": "ligne", "points": ligne}).json()
    herites = api.get("/terrains/1/elements-associes").json()
    assert {e["provenance"]["element_id"] for e in herites} == {risque["id"], keyline["id"]}
    crue = next(e for e in herites if e["nom"] == "Crue")
    assert crue["id"] < 0 and crue["provenance"]["nom"] == "Commune" and crue["provenance"]["scenario_id"] == sid
    limites = shapely.Polygon(api.get("/terrains/1").json()["contour"])
    forme = shapely.Polygon(crue["geometrie"]["points"])
    attendu = limites.intersection(shapely.box(-500, -500, 10, 500))
    assert forme.symmetric_difference(attendu).area < 0.5
    trace = shapely.LineString(next(e for e in herites if e is not crue)["geometrie"]["points"])
    assert limites.buffer(0.1).contains(trace) and trace.length > 25
    # Rien n'est ajouté au scénario, et rien ne peut le modifier.
    assert all(e["id"] > 0 for e in api.get("/scenarios/1").json()["elements"])
    assert api.put(f"/elements/{crue['id']}", json={"nom": "X"}).status_code == 404


def test_herites_seulement_pour_qui_lit_le_territoire(api):  # noqa: F811
    t, sid = _integre(api)
    ligne = _grille_territoire(api, t["id"], [[-500, 5], [500, 5]])
    _poser(api, sid, "voie", {"type": "ligne", "points": ligne})
    api.put("/scenarios/1/visibilite", json={"visibilite": "public"})
    entetes = dict(api.headers)
    lecteur = _inscrire(api, "lecteur@x.y")
    api.headers.update(lecteur)
    assert api.get("/terrains/1/elements-associes").json() == []
    api.headers.update(entetes)
    api.put(f"/scenarios/{sid}/visibilite", json={"visibilite": "public"})
    api.headers.update(lecteur)
    assert len(api.get("/terrains/1/elements-associes").json()) == 1


def test_interfaces_des_terrains(api):  # noqa: F811
    t, sid = _integre(api)
    api.post("/scenarios/1/verrou/acquerir")
    api.put("/terrains/1/limites", json={"contour": [[-100, -100], [200, -100], [200, 200], [-100, 200]]})
    assert api.get(f"/terrains/{t['id']}/elements-associes").json() == []  # tout est loin des bords

    def poser(type_, geometrie, **attributs):
        r = _poser(api, 1, type_, geometrie, attributs=attributs)
        assert r.status_code == 201, r.text
        return r.json()["id"]

    sortie = poser("baissiere", {"type": "ligne", "points": [[50, 50], [195, 50]]}, trop_plein="B")
    poser("baissiere", {"type": "ligne", "points": [[60, 60], [195, 60]]}, trop_plein="A")  # déborde au milieu
    fosse = poser("fosse", {"type": "ligne", "points": [[100, 150], [100, 260]]})
    mare = poser("mare", {"type": "cercle", "centre_x": 185, "centre_y": 150, "rayon": 5})
    haie = poser("haie", {"type": "ligne", "points": [[-90, 0], [-90, 100]]})
    poser("haie", {"type": "ligne", "points": [[0, 0], [0, 100]]})
    vus = api.get(f"/terrains/{t['id']}/elements-associes").json()
    natures = {(e["provenance"]["element_id"], e["type_catalogue"], e["attributs"].get("nature")) for e in vus}
    assert natures == {
        (sortie, "franchissement_eau", "Exutoire de baissière"),
        (fosse, "franchissement_eau", "Fossé"),
        (mare, "franchissement_eau", "Trop-plein de mare"),
        (mare, "mare_bordure", None),
        (haie, "haie", None),
    }
    assert len({e["id"] for e in vus}) == 5
    point = next(e for e in vus if e["attributs"].get("nature") == "Fossé")["geometrie"]
    [attendu, _] = _grille_territoire(api, t["id"], [[100, 200], [0, 0]])
    assert [point["x"], point["y"]] == pytest.approx(attendu, abs=0.001)


# --- Ombres portées -------------------------------------------------------------------------


def test_course_du_soleil():
    ete, hiver = (ombres.positions_soleil(47.0, s) for s in ("Été", "Hiver"))
    assert len(ete) > len(hiver) > 4
    # À midi, plein sud, à 90 − latitude ± 23,44°.
    midi = lambda p: min(p, key=lambda x: abs(x[0]))  # noqa: E731
    assert midi(hiver)[1] == pytest.approx(-1) and math.degrees(math.atan(midi(hiver)[2])) == pytest.approx(19.56, abs=0.01)
    assert math.degrees(math.atan(midi(ete)[2])) == pytest.approx(66.44, abs=0.01)
    assert hiver[0][0] > 0 > hiver[-1][0]  # levé à l'est, couché à l'ouest


def test_longueur_de_l_ombre():
    # Mur est-ouest de 20 m, soleil au sud à 45° : ombre de 20 m au nord du mur.
    z = np.zeros((101, 101))
    z[60, :] = 20.0
    ombre = ombres.a_l_ombre(z, 1.0, 0.0, -1.0, 1.0)
    assert ombre[41:60, 50].all() and not ombre[61:, 50].any() and not ombre[:40, 50].any()


def test_portee_des_ombres_lointaines():
    # Le cumul par doublement ne saute ni ne prolonge une ombre longue.
    z = np.zeros((400, 5))
    z[380, :] = 50.0
    ombre = ombres.a_l_ombre(z, 1.0, 0.0, -1.0, 0.2)[:, 2]
    assert ombre[380 - 245 : 380].all() and not ombre[: 380 - 255].any()


def test_ombres_du_territoire(api):  # noqa: F811
    t = _territoire(api, demi_m=300)
    sid = _carte(api, t)
    batiment = [[-2, 0], [2, 0], [2, 1], [-2, 1]]  # 80 × 20 m
    chemin = f"/scenarios/{sid}/ombres"
    sans = api.post(chemin, json={"saison": "Hiver", "part_jour_pct": 50})
    assert sans.status_code == 200, sans.text
    _poser(api, sid, "grand_batiment", {"type": "polygone", "points": batiment}, attributs={"hauteur_m": 60})
    avec = api.post(chemin, json={"saison": "Hiver", "part_jour_pct": 50}).json()
    assert avec["creees"] and avec["supprimees"] == sans.json()["creees"]
    elements = {e["id"]: e for e in api.get(f"/scenarios/{sid}").json()["elements"]}
    ombre = shapely.union_all([shapely.Polygon(elements[i]["geometrie"]["points"]) for i in avec["creees"]])
    # Au nord du bâtiment (y vers le sud), pas au sud.
    assert ombre.contains(shapely.Point(0, -1)) and not ombre.contains(shapely.Point(0, 3))
    # Une autre saison ne remplace pas celle-ci ; un terrain n'a pas ce calcul.
    ete = api.post(chemin, json={"saison": "Été", "part_jour_pct": 50}).json()
    assert ete["supprimees"] == []
    api.post("/scenarios/1/verrou/acquerir")
    assert api.post("/scenarios/1/ombres", json={}).status_code == 422
