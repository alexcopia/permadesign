import pytest

from app.models import Scenario, Terrain
from app.schemas.element import ElementCreate, ElementUpdate
from app.schemas.geometrie import GeometriePoint, GeometriePolygone
from app.services import elements as service
from app.services.erreurs import ValidationMetierError


@pytest.fixture
def scenario(session):
    terrain = Terrain(nom="T", ancrage_lat=47.0, ancrage_lon=-0.8)
    session.add(terrain)
    session.flush()
    sc = Scenario(terrain_id=terrain.id, nom="S")
    session.add(sc)
    session.flush()
    return sc


def _point(session, sc, type_slug, **kw):
    return service.creer_element(
        session,
        sc.id,
        ElementCreate(
            type_catalogue=type_slug,
            primitive_geometrique="point",
            geometrie=GeometriePoint(type="point", x=1, y=1),
            **kw,
        ),
    )


def test_changer_type_reinitialise_attributs_et_erp(session, scenario):
    el = _point(session, scenario, "element_libre")
    assert el.type_catalogue == "element_libre"

    modifie = service.modifier_element(
        session, el.id, ElementUpdate(type_catalogue="guilde")
    )
    assert modifie.type_catalogue == "guilde"
    assert modifie.attributs == {}  # schéma différent → réinitialisé
    assert modifie.categorie_erp == "GLD"  # défaut du nouveau type
    assert modifie.primitive_geometrique == "point"  # inchangée


def test_element_deja_type_non_retypable(session, scenario):
    # Un élément déjà typé (non libre) ne peut pas changer de type.
    el = _point(session, scenario, "guilde")
    with pytest.raises(ValidationMetierError):
        service.modifier_element(session, el.id, ElementUpdate(type_catalogue="source"))


def test_retour_element_libre_autorise(session, scenario):
    # Chemin d'annulation (Ctrl+Z) : un élément typé peut revenir à élément libre.
    el = _point(session, scenario, "guilde")
    modifie = service.modifier_element(
        session, el.id, ElementUpdate(type_catalogue="element_libre")
    )
    assert modifie.type_catalogue == "element_libre"


def test_changer_type_primitive_incompatible_refuse(session, scenario):
    # 'chemin' n'accepte que la primitive 'ligne' ; un point ne peut pas devenir chemin.
    el = _point(session, scenario, "element_libre")
    with pytest.raises(ValidationMetierError):
        service.modifier_element(session, el.id, ElementUpdate(type_catalogue="chemin"))


def test_devenir_zone_recalcule_appartenances(session, scenario):
    # Un polygone libre englobant un point, converti en zone permacole → le point
    # se voit rattacher à la zone.
    zone = service.creer_element(
        session,
        scenario.id,
        ElementCreate(
            type_catalogue="element_libre",
            primitive_geometrique="polygone",
            geometrie=GeometriePolygone(type="polygone", points=[(0, 0), (10, 0), (10, 10), (0, 10)]),
        ),
    )
    point = _point(session, scenario, "guilde")  # à l'intérieur (1,1)
    assert point.zone_permacole_id is None

    service.modifier_element(
        session,
        zone.id,
        ElementUpdate(type_catalogue="zone_permacole", attributs={"numero_zone": 2}),
    )
    session.refresh(point)
    assert point.zone_permacole_id == zone.id
