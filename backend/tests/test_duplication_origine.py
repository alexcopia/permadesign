from app.models import Scenario, Terrain
from app.schemas.element import ElementCreate
from app.schemas.geometrie import GeometriePoint
from app.services import elements as elements_service
from app.services import scenarios as scenarios_service


def test_duplication_pose_origine_id(session):
    """Chaque élément d'une variante pointe vers son élément source (diff rapport)."""
    terrain = Terrain(nom="T", ancrage_lat=47.0, ancrage_lon=-0.8)
    session.add(terrain)
    session.flush()
    scenario = Scenario(terrain_id=terrain.id, nom="Principal")
    session.add(scenario)
    session.flush()
    source = elements_service.creer_element(
        session,
        scenario.id,
        ElementCreate(
            type_catalogue="guilde",
            primitive_geometrique="point",
            geometrie=GeometriePoint(type="point", x=1, y=1),
            nom="G1",
        ),
    )
    assert source.origine_id is None  # créé de novo

    variante = scenarios_service.dupliquer_scenario(session, scenario.id, "Variante")
    clones = [e for e in variante.elements]
    assert len(clones) == 1
    assert clones[0].origine_id == source.id
    assert clones[0].id != source.id
