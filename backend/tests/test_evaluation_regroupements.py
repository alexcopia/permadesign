"""Regroupements ELT (spec 8) : un regroupement détaillé est évalué par ses
enfants ; sa propre surface ne s'ajoute pas (pas de double comptage)."""

from app.models import Scenario, Terrain
from app.schemas.element import ElementCreate, ElementUpdate, RegrouperRequest
from app.schemas.geometrie import GeometriePolygone
from app.services import elements as elements_service
from app.services.evaluation import construire_payload


def _carre(x, y, c):
    return GeometriePolygone(type="polygone", points=[[x, y], [x + c, y], [x + c, y + c], [x, y + c]])


def _scenario(session):
    terrain = Terrain(nom="T", ancrage_lat=47.0, ancrage_lon=-0.8, taille_cellule_m=1.0)
    session.add(terrain)
    session.flush()
    scenario = Scenario(terrain_id=terrain.id, nom="S")
    session.add(scenario)
    session.flush()
    return scenario


def _planche(session, scenario, x):
    return elements_service.creer_element(
        session,
        scenario.id,
        ElementCreate(type_catalogue="guilde", primitive_geometrique="polygone", geometrie=_carre(x, 0, 2)),
    )


def test_regroupement_detaille_evalue_par_ses_enfants(session):
    scenario = _scenario(session)
    a, b = _planche(session, scenario, 0), _planche(session, scenario, 4)
    groupe = elements_service.regrouper(session, scenario.id, RegrouperRequest(element_ids=[a.id, b.id]))
    payload = construire_payload(session, scenario)
    # 2 planches de 4 m² ; l'enveloppe du regroupement (bien plus grande) n'est pas ajoutée.
    assert payload["synthese"]["aire_elements_m2"] == 8.0
    assert payload["synthese"]["nb_guildes"] == 2
    par_id = {e["id"]: e for e in payload["elements"]}
    assert par_id[groupe.id]["evalue_par_enfants"] is True
    assert par_id[a.id]["parent_id"] == groupe.id and par_id[a.id]["evalue_par_enfants"] is False


def test_regroupement_sans_enfant_garde_son_estimation(session):
    scenario = _scenario(session)
    a, b = _planche(session, scenario, 0), _planche(session, scenario, 4)
    groupe = elements_service.regrouper(session, scenario.id, RegrouperRequest(element_ids=[a.id, b.id]))
    aire_groupe = next(e["aire_m2"] for e in construire_payload(session, scenario)["elements"] if e["id"] == groupe.id)
    # Les enfants quittent le regroupement : il redevient une estimation sommaire.
    for e in (a, b):
        elements_service.modifier_element(session, e.id, ElementUpdate(parent_id=None))
    synthese = construire_payload(session, scenario)["synthese"]
    assert synthese["aire_elements_m2"] == round(8.0 + aire_groupe, 2)


def test_zones_hors_de_la_surface_totale(session):
    """Les zones sont des repères, pas des éléments : leur surface reste un
    indicateur propre mais ne s'additionne pas à celle des éléments."""
    scenario = _scenario(session)
    _planche(session, scenario, 0)
    for slug, attributs in (("zone_permacole", {"numero_zone": 1}), ("zone_fonctionnelle", {})):
        elements_service.creer_element(
            session,
            scenario.id,
            ElementCreate(
                type_catalogue=slug, primitive_geometrique="polygone", geometrie=_carre(-1, -1, 10), attributs=attributs
            ),
        )
    payload = construire_payload(session, scenario)
    assert payload["synthese"]["aire_elements_m2"] == 4.0
    assert payload["synthese"]["nb_zones"] == 2
    zones = [e for e in payload["elements"] if e["est_zone"]]
    assert [z["aire_m2"] for z in zones] == [100.0, 100.0]
    assert [(z["nature"], z["numero_zone"], z["aire_m2"]) for z in payload["synthese"]["surfaces_zones"]] == [
        ("permacole", 1, 100.0),
        ("fonctionnelle", None, 100.0),
    ]


def test_surface_du_terrain_distincte(session):
    scenario = _scenario(session)
    assert construire_payload(session, scenario)["synthese"]["aire_terrain_m2"] is None
    scenario.terrain.contour = [[0, 0], [20, 0], [20, 10], [0, 10]]
    _planche(session, scenario, 0)
    synthese = construire_payload(session, scenario)["synthese"]
    assert synthese["aire_terrain_m2"] == 200.0
    assert synthese["aire_elements_m2"] == 4.0


def test_zones_de_sol_hors_de_l_evaluation(session):
    scenario = _scenario(session)
    _planche(session, scenario, 0)
    avant = construire_payload(session, scenario)
    sol = ElementCreate(type_catalogue="zone_sol", primitive_geometrique="polygone", geometrie=_carre(0, 0, 9))
    elements_service.creer_zone_sol(session, scenario.terrain, sol)
    assert construire_payload(session, scenario) == avant
