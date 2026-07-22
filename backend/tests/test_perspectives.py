import pytest

from app.models import Scenario, Terrain
from app.schemas.element import ElementCreate
from app.schemas.geometrie import GeometriePoint
from app.schemas.perspective import PerspectiveCreate
from app.services import elements as elements_service
from app.services import perspectives as service
from app.services.erreurs import IntrouvableError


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
            nom="G1",
        ),
    )
    return scenario, element


def test_renommer(session, contexte):
    scenario, _ = contexte
    p = service.creer(session, scenario.id, PerspectiveCreate(nom="Ancien nom"))
    renommee = service.renommer(session, p.id, "Nouveau nom")
    assert renommee.id == p.id
    assert renommee.nom == "Nouveau nom"


def test_creer_ajouter_retirer(session, contexte):
    scenario, element = contexte
    p = service.creer(session, scenario.id, PerspectiveCreate(nom="Verger"))
    assert p.element_ids == []
    service.ajouter_element(session, p.id, element.id)
    assert element.id in p.element_ids
    # Idempotent : pas de doublon.
    service.ajouter_element(session, p.id, element.id)
    assert p.element_ids.count(element.id) == 1
    service.retirer_element(session, p.id, element.id)
    assert element.id not in p.element_ids


def test_serialiser_filtre_ids_supprimes(session, contexte):
    scenario, element = contexte
    p = service.creer(session, scenario.id, PerspectiveCreate(nom="Verger"))
    service.ajouter_element(session, p.id, element.id)
    elements_service.supprimer_element(session, element.id)
    # L'id d'un élément supprimé est filtré à la sérialisation.
    assert service.serialiser(session, p)["element_ids"] == []


def test_supprimer_perspective(session, contexte):
    scenario, _ = contexte
    p = service.creer(session, scenario.id, PerspectiveCreate(nom="X"))
    service.supprimer(session, p.id)
    with pytest.raises(IntrouvableError):
        service.obtenir(session, p.id)
