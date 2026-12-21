import pytest

from app.models import Scenario, Terrain
from app.schemas.annotation import AnnotationCreate, AnnotationUpdate
from app.schemas.element import ElementCreate
from app.schemas.geometrie import GeometriePoint
from app.services import annotations as service
from app.services import elements as elements_service
from app.services.erreurs import IntrouvableError, ValidationMetierError


@pytest.fixture
def contexte(session):
    terrain = Terrain(nom="T", ancrage_lat=47.0, ancrage_lon=-0.8)
    session.add(terrain)
    session.flush()
    scenario = Scenario(terrain_id=terrain.id, nom="S")
    session.add(scenario)
    session.flush()
    element = elements_service.creer_element(
        session,
        scenario.id,
        ElementCreate(
            type_catalogue="guilde",
            primitive_geometrique="point",
            geometrie=GeometriePoint(type="point", x=1, y=1),
        ),
    )
    return scenario, element


def test_creer_defaut(session, contexte):
    scenario, element = contexte
    a = service.creer(session, scenario.id, AnnotationCreate(element_id=element.id))
    assert a.texte == "Nouvelle annotation"
    assert (a.offset_x, a.offset_y, a.visible) == (2.0, -2.0, True)


def test_annotations_successives_decalees(session, contexte):
    scenario, element = contexte
    a1 = service.creer(session, scenario.id, AnnotationCreate(element_id=element.id))
    a2 = service.creer(session, scenario.id, AnnotationCreate(element_id=element.id))
    assert (a1.offset_x, a1.offset_y) == (2.0, -2.0)
    assert (a2.offset_x, a2.offset_y) == (3.5, -3.5)


def test_modifier_texte_offset_visibilite(session, contexte):
    scenario, element = contexte
    a = service.creer(session, scenario.id, AnnotationCreate(element_id=element.id, texte="# Titre"))
    service.modifier(
        session, a.id, AnnotationUpdate(texte="**gras**", offset_x=5, offset_y=-1, visible=False)
    )
    assert a.texte == "**gras**"
    assert (a.offset_x, a.offset_y, a.visible) == (5.0, -1.0, False)


def test_element_inexistant(session, contexte):
    scenario, _ = contexte
    with pytest.raises(IntrouvableError):
        service.creer(session, scenario.id, AnnotationCreate(element_id=99999))


def test_element_autre_scenario_refuse(session, contexte):
    scenario, _ = contexte
    autre = Scenario(terrain_id=scenario.terrain_id, nom="Autre")
    session.add(autre)
    session.flush()
    element_autre = elements_service.creer_element(
        session,
        autre.id,
        ElementCreate(
            type_catalogue="guilde",
            primitive_geometrique="point",
            geometrie=GeometriePoint(type="point", x=0, y=0),
        ),
    )
    with pytest.raises(ValidationMetierError):
        service.creer(session, scenario.id, AnnotationCreate(element_id=element_autre.id))
