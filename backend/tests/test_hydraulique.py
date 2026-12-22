"""Dimensionnement hydraulique des baissières : formules, bassins, cascade."""

import numpy as np
import pytest
import shapely

from app.schemas.climat import ClimatOut
from app.schemas.pedologie import PedologieOut
from app.models import Element
from app.schemas.element import ElementCreate
from app.seed import COUVERTURES_SOL
from app.services import elements as elements_service
from app.services import bassins, generation_baissieres, hydraulique, hydrologie, precipitations
from app.services.hydrologie import Bassin
from app.services.modele_terrain import forme_locale

from test_annulation_suppression import api  # noqa: F401
from test_baissieres import _relief_grossier
from test_modele_terrain import _carre, _poser, _terrain

CLIMAT = ClimatOut(
    zone="Océanique altéré", code_koppen="Cfb", rusticite_usda="8b", temperature_moyenne_c=11,
    precipitations_mm=720, jours_de_gel=30, source="test",
)
PLUIES = precipitations.estimer(CLIMAT.zone, CLIMAT.precipitations_mm)
SOL = PedologieOut(
    unite_typologique="Sol", texture="limoneuse", ph=6.5, profondeur_cm=80, reserve_utile_mm=100,
    drainage="moyen", matiere_organique_pct=2, source="test",
)


# --- Formules -----------------------------------------------------------------------

EXEMPLE_AREAS = Bassin(surface_m2=5_589_000, longueur_m=4059, pente=51 / 4059)


@pytest.mark.parametrize(
    "formule,minutes",
    [("Kirpich", 63), ("Giandotti", 164), ("Ventura", 161), ("Passini", 165), ("Cemagref", 79)],
)
def test_temps_de_concentration_de_l_exemple_de_l_areas(formule, minutes):
    calcule = hydrologie.temps_de_concentration(formule, EXEMPLE_AREAS, 74)
    assert calcule == pytest.approx(minutes, rel=0.02)


def test_mockus_depend_du_sol_et_de_l_occupation():
    def tc(couverture, sol):
        cn = hydrologie.curve_number(couverture, sol)
        return hydrologie.temps_de_concentration("Mockus", Bassin(50_000, 300, 0.05), cn)

    # 984 pieds, CN 74, 5 % : 984^0,8 · 4,51^0,7 / (1140 · √5) h.
    assert tc("Prairie", "Limono-argileux") == pytest.approx(16.8, abs=0.2)
    assert tc("Boisé", "Sableux") > tc("Prairie", "Sableux") > tc("Cultures sarclées", "Argileux compact")


def test_ruissellement_tableau_du_setra():
    c = hydrologie.coefficient_decennal
    assert c("Prairie", "Limono-argileux", 7) == 0.36
    assert c("Cultures sarclées", "Argileux compact", 25) == 0.82
    assert c("Boisé", "Sableux", 2) == 0.10
    assert c("Boisé", "Crayeux", 2) == pytest.approx(0.20)


def test_ruissellement_des_couvertures_absentes_du_setra():
    assert set(COUVERTURES_SOL) == set(hydrologie._RUISSELLEMENT) == set(hydrologie._CURVE_NUMBER)
    for sol in ("Sableux", "Limono-argileux", "Argileux compact"):
        for pente in (2, 7, 25):
            c = {nom: hydrologie.coefficient_decennal(nom, sol, pente) for nom in COUVERTURES_SOL}
            attendu = max(0.7 * c["Cultures sarclées"], c["Prairie"])
            assert c["Autres cultures"] == pytest.approx(attendu, abs=0.0051)
            assert c["Semi-perméable"] == max(0.5, c["Prairie"])
            assert c["Imperméable"] == 1
        cn = [hydrologie.curve_number(nom, sol) for nom in COUVERTURES_SOL]
        assert cn == sorted(cn)  # du plus au moins absorbant


def test_ruissellement_centennal_de_l_exemple_du_setra():
    # C10 = 0,37 ; P10 = 48 mm, P100 = 67 mm : P0 = 25,8 mm.
    assert hydrologie.coefficient_rare(0.37, 67 / 48) == pytest.approx(0.8 * (1 - 25.8 / 67), abs=0.001)
    assert hydrologie.coefficient_rare(0.82, 1.5) == 0.82


def test_pluie_decennale_et_methode_rationnelle():
    # Région III, 15 min : 111 mm/h ; sur 3 ha imperméables, un peu moins d'1 m³/s.
    i = hydrologie.intensite_mm_h(*hydrologie.MONTANA_10["III"], 15)
    assert i == pytest.approx(111.17, abs=0.1)
    assert hydrologie.debit_l_s(1, i, 30_000) == pytest.approx(926, abs=1)


def test_saisons_d_apres_les_pluies_mensuelles():
    seche, humide = hydrologie.saisons([90, 70, 60, 60, 60, 40, 20, 30, 70, 100, 110, 100])
    assert (seche.mois, seche.mm_par_mois) == ("juin – août", pytest.approx(30))
    assert (humide.mois, humide.mm_par_mois) == ("oct. – déc.", pytest.approx(310 / 3))


# --- Bassins -------------------------------------------------------------------------


def _versant(est, nord):
    return 40.0 + 0.1 * nord


def _bassins(altitude, axes, cote=80, autres=()):
    emprise = shapely.box(0, 0, cote, cote)
    relief = bassins.relief_lisse(emprise, altitude, 0.5, emprise)
    return bassins.bassins(relief, {i: (shapely.LineString(a), 1.0) for i, a in enumerate(axes)}, list(autres))


def test_bassin_d_un_versant_partage_entre_deux_baissieres():
    b = _bassins(_versant, [[(20, 50), (60, 50)], [(20, 30), (60, 30)]])
    # Celle du bas ne reçoit que la bande entre les deux.
    assert b[1].surface_m2 == pytest.approx(40 * 19, rel=0.08)
    assert b[1].longueur_m == pytest.approx(19, abs=2)
    assert b[1].pente_chemin == pytest.approx(0.1, abs=0.01)
    assert not b[1].tronque
    # Celle du haut reçoit tout jusqu'au bord du relief, où l'information s'arrête.
    assert b[0].surface_m2 == pytest.approx(40 * 29.5, rel=0.08)
    assert b[0].tronque


def test_sur_un_tres_grand_relief_les_mailles_restent_fines_pres_des_baissieres():
    autour = shapely.box(2000, 2000, 2400, 2300)
    relief = bassins.relief_lisse(shapely.box(0, 0, 12_000, 6_000), _versant, 8.0, autour)
    assert relief.pas == pytest.approx(bassins.PAS_MAX_M, rel=0.01)
    # Tout ce que les mailles permettent, autour des baissières.
    assert relief.est[0] <= 2000 - bassins.AMONT_MIN_M and relief.nord[0] >= 2300 + bassins.AMONT_MIN_M
    petit = bassins.relief_lisse(shapely.box(0, 0, 300, 200), _versant, 8.0, autour)
    assert petit.pas == 1.0 and petit.est[-1] >= 300


def test_un_creux_deborde_et_un_vallon_concentre():
    def cuvette(est, nord):
        return _versant(est, nord) - 2.0 * np.exp(-(((est - 40) / 5) ** 2) - ((nord - 60) / 5) ** 2)

    def vallon(est, nord):
        return _versant(est, nord) - 2.0 * np.exp(-(((est - 40) / 10) ** 2))

    axe = [(20, 40), (60, 40)]
    regulier = _bassins(_versant, [axe])[0].surface_m2
    assert _bassins(cuvette, [axe])[0].surface_m2 == pytest.approx(regulier, rel=0.1)
    court = [(35, 40), (45, 40)]
    assert _bassins(vallon, [court])[0].surface_m2 > 1.5 * _bassins(_versant, [court])[0].surface_m2


def test_un_autre_ouvrage_arrete_l_eau():
    fosse = shapely.LineString([(20, 45), (60, 45)]).buffer(0.75)
    avec = _bassins(_versant, [[(20, 40), (60, 40)]], autres=[fosse])[0]
    assert avec.surface_m2 < 40 * 6


# --- Scénario --------------------------------------------------------------------------


def _baissiere(session, scenario, nord, **attributs):
    base = {"largeur_m": 1.0, "profondeur_m": 0.4, "trop_plein": "B"}
    points = {"type": "ligne", "points": [[-10, -nord], [10, -nord]], "mode": "angulaire"}
    return _poser(session, scenario, "baissiere", points, "ligne", {**base, **attributs})


def _calcul(session, scenario):
    session.flush()
    session.expire_all()
    r = hydraulique.calculer(hydraulique.rassembler(scenario, CLIMAT, PLUIES, SOL))
    return r, {b["element_id"]: b for b in r["baissieres"]}


def _volume(b, ans):
    return next(v for v in b["volumes"] if v["retour_ans"] == ans)


def test_bilan_d_une_baissiere(session):
    scenario = _terrain(session, pente_nord=0.1)
    e = _baissiere(session, scenario, 0)
    r, par_id = _calcul(session, scenario)
    b = par_id[e.id]
    assert r["relief"] and b["origine_surface"] == "relief"
    assert b["capacite_m3"] == pytest.approx(2 / 3 * 1.0 * 0.4 * 20, rel=0.02)  # de niveau : pleine
    assert b["hypotheses"]["type_sol"] == "Limono-argileux"
    assert b["hypotheses"]["region_pluie"] == "I"
    assert b["hypotheses"]["formule_tc"] == "Kirpich" and b["raison_formule"]
    assert b["temps_concentration_min"] == hydrologie.TC_MIN_MIN
    debits = [d["debit_l_s"] for d in b["debits"]]
    assert debits == sorted(debits) and debits[0] > 0  # sèche < humide < 10 ans < 100 ans
    for ans in (10, 100):
        v = _volume(b, ans)
        retenu = v["ruissele_m3"] + v["recu_m3"] - v["infiltre_m3"] - v["excedent_m3"]
        assert 0 <= retenu <= b["capacite_m3"] + 1e-9
    assert _volume(b, 100)["ruissele_m3"] > 1.5 * _volume(b, 10)["ruissele_m3"]


def test_en_pente_elle_retient_moins(session):
    scenario = _terrain(session, pente_nord=0.1)
    points = {"type": "ligne", "points": [[-10, 0], [10, 2]], "mode": "angulaire"}  # descend de 20 cm vers B
    e = _poser(session, scenario, "baissiere", points, "ligne", {"largeur_m": 1.0, "profondeur_m": 0.4, "trop_plein": "B"})
    capacite = _calcul(session, scenario)[1][e.id]["capacite_m3"]
    assert 0.4 * 5.36 < capacite < 0.8 * 5.36


def test_l_exces_passe_a_la_suivante(session):
    scenario = _terrain(session, pente_nord=0.1)
    haut = _baissiere(session, scenario, 6, surface_alimentation_m2=3000)
    # Décalée pour que le trop-plein (est) tombe dedans.
    bas = _baissiere(session, scenario, 0)
    geometrie = {"type": "ligne", "points": [[-5, 0], [15, 0]], "mode": "angulaire"}
    bas.geometrie = geometrie
    par_id = _calcul(session, scenario)[1]
    b_haut, b_bas = par_id[haut.id], par_id[bas.id]
    assert b_haut["origine_surface"] == "saisie" and b_haut["vers_id"] == bas.id
    assert _volume(b_haut, 10)["excedent_m3"] > 0
    assert _volume(b_bas, 10)["recu_m3"] == pytest.approx(_volume(b_haut, 10)["excedent_m3"])
    assert b_bas["debit_trop_plein_l_s"] > b_haut["debit_trop_plein_l_s"]
    assert b_haut["profondeur_decennale_m"] > 0.4
    # Dimensionné à cette largeur, le seuil laisse passer le débit centennal.
    lame = 0.15
    assert b_haut["largeur_trop_plein_conseillee_m"] * 1.7 * lame**1.5 * 1000 == pytest.approx(
        b_haut["debit_trop_plein_l_s"]
    )


def test_hypotheses_propres_puis_de_la_zone(session):
    scenario = _terrain(session, pente_nord=0.1)
    zone = _poser(
        session, scenario, "zone_baissieres", _carre(-12, -12, 24), "polygone",
        {"type_sol": "Sableux", "occupation": "Boisé", "montana_a10": 8.0, "montana_b10": 0.6},
    )
    e = _baissiere(session, scenario, 0, occupation="Autres cultures", montana_a100=9.0)
    e.parent_id = zone.id
    b = _calcul(session, scenario)[1][e.id]
    h = b["hypotheses"]
    assert (h["type_sol"], h["occupation"], h["montana_a10"]) == ("Sableux", "Autres cultures", 8.0)
    # Un coefficient de Montana sans l'autre est ignoré.
    assert h["montana_a100"] == pytest.approx(12.0) and "montana_a100" in h["estimees"]
    assert "type_sol" not in h["estimees"] and "duree_pluie_min" in h["estimees"]


def _zone(session, scenario, est, nord, cote, couverture):
    attributs = {"numero_zone": 2, **({"couverture_sol": couverture} if couverture else {})}
    return _poser(session, scenario, "zone_permacole", _carre(est, nord, cote), "polygone", attributs)


def _parts(b):
    return {(c["couverture"], c["supposee"]): c["part"] for c in b["couvertures"]}


def test_couverture_du_bassin_d_apres_les_zones_permacoles(session):
    scenario = _terrain(session, pente_nord=0.1)
    e = _baissiere(session, scenario, 0)
    sans = _calcul(session, scenario)[1][e.id]
    assert _parts(sans) == {("Prairie", True): 1.0}

    # Tout le terrain boisé ; la moitié ouest, dans une zone plus petite, imperméable ;
    # une zone qui n'en dit rien ne change rien.
    _zone(session, scenario, -200, -200, 400, "Boisé")
    _zone(session, scenario, -100, -50, 100, "Imperméable")
    _zone(session, scenario, -5, -20, 10, None)
    b = _calcul(session, scenario)[1][e.id]
    parts = _parts(b)
    assert set(parts) == {("Boisé", False), ("Imperméable", False)}
    assert sum(parts.values()) == pytest.approx(1)
    assert parts["Imperméable", False] == pytest.approx(0.5, abs=0.05)

    # Moyenne pondérée, plus la pluie tombée dans la baissière.
    c = {x["couverture"]: x["coefficient"] for x in b["couvertures"]}
    totale = b["surface_alimentation_m2"]
    moyen = parts["Boisé", False] * c["Boisé"] + parts["Imperméable", False] * c["Imperméable"]
    debits = {d["pluie"]: d for d in b["debits"]}
    assert debits["decennale"]["coefficient"] == pytest.approx((moyen * (totale - 20) + 20) / totale)
    # Sol sec : seul le bois ruisselle deux fois moins.
    sec = parts["Boisé", False] * c["Boisé"] / 2 + parts["Imperméable", False]
    assert debits["seche"]["coefficient"] == pytest.approx((sec * (totale - 20) + 20) / totale)
    assert _volume(b, 10)["ruissele_m3"] > _volume(sans, 10)["ruissele_m3"]


def test_la_couverture_saisie_l_emporte_sur_les_zones(session):
    scenario = _terrain(session, pente_nord=0.1)
    _zone(session, scenario, -200, -200, 400, "Imperméable")
    e = _baissiere(session, scenario, 0, occupation="Boisé")
    b = _calcul(session, scenario)[1][e.id]
    assert _parts(b) == {("Boisé", False): 1.0}
    assert "occupation" not in b["hypotheses"]["estimees"]


def test_couverture_sans_relief_celle_que_la_baissiere_traverse(session):
    scenario = _terrain(session, pente_nord=0.1)
    session.delete(scenario.terrain.mnt)
    session.flush()
    _zone(session, scenario, -50, -50, 100, "Prairie")
    _zone(session, scenario, 5, -10, 20, "Cultures sarclées")  # le quart est
    e = _baissiere(session, scenario, 0)
    assert _parts(_calcul(session, scenario)[1][e.id]) == pytest.approx(
        {("Prairie", False): 0.75, ("Cultures sarclées", False): 0.25}
    )


def _sol(session, scenario, est, nord, cote, **attributs):
    data = ElementCreate(
        type_catalogue="zone_sol", primitive_geometrique="polygone", geometrie=_carre(est, nord, cote),
        attributs=attributs,
    )
    return elements_service.creer_zone_sol(session, scenario.terrain, data)


def _sols(b):
    return {(s["sol"], s["general"]): s["part"] for s in b["sols"]}


def test_ruissellement_selon_les_zones_de_sol(session):
    scenario = _terrain(session, pente_nord=0.1)
    e = _baissiere(session, scenario, 0)
    sans = _calcul(session, scenario)[1][e.id]
    assert _sols(sans) == {("Limono-argileux", True): 1.0}

    # Moitié ouest argileuse et boisée, moitié est au sol général, en prairie.
    _sol(session, scenario, -100, -50, 100, texture="argileuse")
    _zone(session, scenario, -100, -50, 100, "Boisé")
    b = _calcul(session, scenario)[1][e.id]
    sols = _sols(b)
    assert sols["Argileux compact", False] == pytest.approx(0.5, abs=0.05)
    assert sum(sols.values()) == pytest.approx(1)
    # Le bois est sur l'argile : son coefficient est celui de l'argile, pas une moyenne.
    c = {x["couverture"]: x["coefficient"] for x in b["couvertures"]}
    pente = b["pente_pct"]
    assert c["Boisé"] == pytest.approx(hydrologie.coefficient_decennal("Boisé", "Argileux compact", pente))
    assert c["Prairie"] == pytest.approx(hydrologie.coefficient_decennal("Prairie", "Limono-argileux", pente))


def test_infiltration_du_sol_sous_la_baissiere(session):
    scenario = _terrain(session, pente_nord=0.1)
    e = _baissiere(session, scenario, 0)  # de -10 à 10
    _sol(session, scenario, -100, -50, 100, texture="sableuse")  # moitié ouest
    _sol(session, scenario, 5, -5, 10, infiltration_mm_h=0)  # quart est, mesuré : nul n'est pas vide
    b = _calcul(session, scenario)[1][e.id]
    assert b["hypotheses"]["infiltration_mm_h"] == pytest.approx(0.5 * 30 + 0.25 * 3.5)
    assert "infiltration_mm_h" in b["hypotheses"]["estimees"]
    # Un type de sol saisi vaut pour tout le bassin, et sous la baissière.
    e.attributs = {**e.attributs, "type_sol": "Crayeux"}
    b = _calcul(session, scenario)[1][e.id]
    assert _sols(b) == {("Crayeux", False): 1.0} and b["hypotheses"]["infiltration_mm_h"] == 13


def test_la_plus_petite_zone_de_sol_l_emporte(session):
    scenario = _terrain(session, pente_nord=0.1)
    e = _baissiere(session, scenario, 0)
    _sol(session, scenario, -20, -20, 40, texture="argileuse")
    # Celle-ci ne dit que la vitesse mesurée : la texture reste celle qui l'entoure.
    _sol(session, scenario, -15, -5, 30, infiltration_mm_h=6)
    _sol(session, scenario, -200, -200, 400, texture="sableuse")
    b = _calcul(session, scenario)[1][e.id]
    assert b["hypotheses"]["infiltration_mm_h"] == pytest.approx(6)
    session.delete(scenario.terrain.mnt)
    b = _calcul(session, scenario)[1][e.id]
    assert _sols(b) == {("Argileux compact", False): 1.0}


def test_une_baissiere_de_niveau_se_remplit_entierement_sur_un_relief_grossier(session):
    """Relief d'un grand terrain, au pas de 8 m : le fond doit se lire sur le même sol
    que le tracé, sinon il paraît bosselé et la baissière presque vide."""
    scenario = _terrain(session, pente_nord=0.1)
    _relief_grossier(scenario.terrain)
    zone = _poser(session, scenario, "zone_baissieres", _carre(-120, -120, 240), "polygone", {"largeur_m": 1.0, "profondeur_m": 0.4})
    generation_baissieres.generer(session, zone.id, False)
    session.expire_all()
    _, par_id = _calcul(session, scenario)
    assert len(par_id) > 3
    for id_, b in par_id.items():
        e = session.get(Element, id_)
        pleine = 2 / 3 * 1.0 * 0.4 * forme_locale(e.geometrie, scenario.terrain).length
        assert b["capacite_m3"] > 0.9 * pleine


def test_un_tres_grand_bassin_sort_du_domaine_des_formules_de_debit(session):
    scenario = _terrain(session, pente_nord=0.1)
    petit = _baissiere(session, scenario, 6, surface_alimentation_m2=900_000)
    grand = _baissiere(session, scenario, 0, surface_alimentation_m2=2_000_000)
    par_id = _calcul(session, scenario)[1]
    assert not par_id[petit.id]["hors_domaine"] and par_id[grand.id]["hors_domaine"]
    # Les formules de temps de concentration, elles, suivent la taille du bassin.
    assert par_id[petit.id]["hypotheses"]["formule_tc"] == "Kirpich"
    assert par_id[grand.id]["hypotheses"]["formule_tc"] == "Giandotti"


def test_sans_relief(session):
    scenario = _terrain(session, pente_nord=0.1)
    session.delete(scenario.terrain.mnt)
    session.flush()
    e = _baissiere(session, scenario, 0)
    r, par_id = _calcul(session, scenario)
    assert not r["relief"]
    assert par_id[e.id]["origine_surface"] == "espacement"
    assert par_id[e.id]["surface_alimentation_m2"] == pytest.approx(20 * 12 + 20)


def test_estimations_par_defaut_utilisables():
    """Zones et textures des adaptateurs : toutes connues du calcul."""
    from app.adapters.climat_mock import ZONES
    from app.adapters.pedologie_mock import SOLS

    assert set(ZONES) == set(hydrologie.REGION_PAR_CLIMAT) == set(precipitations._REGIMES)
    assert {hydrologie.sol_de_texture(s[1]) for s in SOLS.values()} <= set(hydrologie.SOLS)


def test_route(api):  # noqa: F811
    r = api.get("/scenarios/1/hydraulique")
    assert r.status_code == 200, r.text
    assert len(r.json()["baissieres"]) == 1
    assert r.json()["precipitations_mm"] > 0
