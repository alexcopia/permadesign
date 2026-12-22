import importlib.util
from pathlib import Path

import pytest

from app.models import Element, Scenario, Signalement, Terrain
from app.schemas.element import ElementCreate, ElementUpdate
from app.schemas.geometrie import GeometriePoint, GeometriePolygone
from app.seed import TYPES_CATALOGUE
from app.services import elements as elements_service
from app.services import signalements as signalements_service
from app.services.erreurs import ValidationMetierError
from sqlalchemy import select


def _preparer(session):
    terrain = Terrain(nom="T", ancrage_lat=47.0, ancrage_lon=-0.8)
    session.add(terrain)
    session.flush()
    scenario = Scenario(terrain_id=terrain.id, nom="S")
    session.add(scenario)
    session.flush()
    return scenario


def _zone(session, scenario_id, points, numero, nom="Zone"):
    return elements_service.creer_element(
        session,
        scenario_id,
        ElementCreate(
            type_catalogue="zone_permacole",
            primitive_geometrique="polygone",
            geometrie=GeometriePolygone(type="polygone", points=points),
            attributs={"numero_zone": numero},
            nom=nom,
        ),
    )


def test_numero_zone_normalise_a_la_creation(session):
    scenario = _preparer(session)
    # Valeur hors bornes et sur-précise : bornée à 6 et arrondie à 2 décimales.
    zone = _zone(session, scenario.id, [[0, 0], [10, 0], [10, 10], [0, 10]], 8.9999, "Z")
    assert zone.attributs["numero_zone"] == 6


def test_numero_zone_normalise_a_la_modification(session):
    scenario = _preparer(session)
    zone = _zone(session, scenario.id, [[0, 0], [10, 0], [10, 10], [0, 10]], 2, "Z")
    elements_service.modifier_element(
        session, zone.id, ElementUpdate(attributs={"numero_zone": -1.239})
    )
    assert zone.attributs["numero_zone"] == 0


def test_assignation_initiale_de_zone(session):
    scenario = _preparer(session)
    zone = _zone(session, scenario.id, [[0, 0], [10, 0], [10, 10], [0, 10]], 2)
    element = elements_service.creer_element(
        session,
        scenario.id,
        ElementCreate(
            type_catalogue="guilde",
            primitive_geometrique="point",
            geometrie=GeometriePoint(type="point", x=5, y=5),
        ),
    )
    assert element.zone_permacole_id == zone.id


def test_divergence_signalee_pas_de_recalcul_silencieux(session):
    scenario = _preparer(session)
    zone = _zone(session, scenario.id, [[0, 0], [10, 0], [10, 10], [0, 10]], 2)
    element = elements_service.creer_element(
        session,
        scenario.id,
        ElementCreate(
            type_catalogue="guilde",
            primitive_geometrique="point",
            geometrie=GeometriePoint(type="point", x=5, y=5),
        ),
    )
    # Déplacement hors de la zone : l'assignation ne change pas, un signalement naît.
    elements_service.modifier_element(
        session, element.id, ElementUpdate(geometrie=GeometriePoint(type="point", x=20, y=20))
    )
    assert element.zone_permacole_id == zone.id
    signalement = session.scalars(
        select(Signalement).where(Signalement.element_id == element.id)
    ).one()
    assert signalement.type == "divergence_zone"
    assert signalement.proposition["zone_permacole_id"] is None

    # La résolution applique la proposition.
    signalements_service.resoudre(session, signalement.id, "appliquer")
    assert element.zone_permacole_id is None


def test_chevauchement_zones_et_zone_intermediaire(session):
    scenario = _preparer(session)
    _zone(session, scenario.id, [[0, 0], [10, 0], [10, 10], [0, 10]], 1, "Z1")
    _zone(session, scenario.id, [[6, 0], [16, 0], [16, 10], [6, 10]], 2, "Z2")

    signalement = session.scalars(
        select(Signalement).where(Signalement.type == "chevauchement_zones")
    ).one()
    assert signalement.proposition["numero_propose"] == 1.5

    signalements_service.resoudre(session, signalement.id, "appliquer")
    zones = session.scalars(
        select(Element).where(Element.type_catalogue == "zone_permacole")
    ).all()
    numeros = sorted((z.attributs or {}).get("numero_zone") for z in zones)
    assert numeros == [1, 1.5, 2]

    # La découpe résout réellement le chevauchement (intersections nulles).
    from app.services.zones import _geo
    from app.services.geometrie import forme_shapely

    formes = [forme_shapely(_geo(z)) for z in zones]
    for i in range(len(formes)):
        for j in range(i + 1, len(formes)):
            assert formes[i].intersection(formes[j]).area < 1e-6


def test_zone_fonctionnelle_se_superpose_librement(session):
    scenario = _preparer(session)
    _zone(session, scenario.id, [[0, 0], [10, 0], [10, 10], [0, 10]], 1)
    elements_service.creer_element(
        session,
        scenario.id,
        ElementCreate(
            type_catalogue="zone_fonctionnelle",
            primitive_geometrique="polygone",
            geometrie=GeometriePolygone(type="polygone", points=[[2, 2], [8, 2], [8, 8], [2, 8]]),
            attributs={"fonction": "zone humide"},
        ),
    )
    chevauchements = session.scalars(
        select(Signalement).where(Signalement.type == "chevauchement_zones")
    ).all()
    assert chevauchements == []


@pytest.mark.parametrize("autre, commune", [("Prairie", "Prairie"), ("Boisé", None), (None, None)])
def test_zone_intermediaire_garde_la_couverture_commune(session, autre, commune):
    scenario = _preparer(session)
    z1 = _zone(session, scenario.id, [[0, 0], [10, 0], [10, 10], [0, 10]], 1, "Z1")
    z2 = _zone(session, scenario.id, [[6, 0], [16, 0], [16, 10], [6, 10]], 2, "Z2")
    for zone, couverture in ((z1, "Prairie"), (z2, autre)):
        elements_service.modifier_element(
            session, zone.id, ElementUpdate(attributs={**zone.attributs, "couverture_sol": couverture})
        )
    signalement = session.scalars(select(Signalement).where(Signalement.type == "chevauchement_zones")).one()
    signalements_service.resoudre(session, signalement.id, "appliquer")
    zones = session.scalars(select(Element).where(Element.type_catalogue == "zone_permacole")).all()
    milieu = next(z for z in zones if z.attributs["numero_zone"] == 1.5)
    assert milieu.attributs.get("couverture_sol") == commune


def test_couverture_du_sol_choisie_dans_la_liste(session):
    zone = _zone(session, _preparer(session).id, [[0, 0], [10, 0], [10, 10], [0, 10]], 1)
    with pytest.raises(ValidationMetierError):
        elements_service.modifier_element(session, zone.id, ElementUpdate(attributs={"couverture_sol": "Perméable"}))


def test_une_base_en_place_recoit_le_schema_du_catalogue():
    """La migration, figée, et le catalogue d'une base neuve disent la même chose."""
    chemin = Path(__file__).parents[1] / "migrations/versions/0022_couverture_sol.py"
    spec = importlib.util.spec_from_file_location("m0022", chemin)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    schema = next(t for t in TYPES_CATALOGUE if t["slug"] == "zone_permacole")["schema_attributs"]
    assert schema[-1] == migration.COUVERTURE_SOL
    assert set(schema[-1]["choix"]) == set(schema[-1]["aides_choix"])
