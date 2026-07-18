import pytest

from app.models import Scenario, Terrain
from app.schemas.element import ElementCreate
from app.schemas.flux import FluxCreate
from app.schemas.geometrie import GeometrieLigne, GeometriePoint
from app.services import elements as elements_service
from app.services import flux as flux_service
from app.services.erreurs import ValidationMetierError


@pytest.fixture
def contexte(session):
    terrain = Terrain(nom="T", ancrage_lat=47.0, ancrage_lon=-0.8)
    session.add(terrain)
    session.flush()
    scenario = Scenario(terrain_id=terrain.id, nom="S")
    session.add(scenario)
    session.flush()
    a = elements_service.creer_element(
        session,
        scenario.id,
        ElementCreate(
            type_catalogue="guilde",
            primitive_geometrique="point",
            geometrie=GeometriePoint(type="point", x=0, y=0),
        ),
    )
    b = elements_service.creer_element(
        session,
        scenario.id,
        ElementCreate(
            type_catalogue="element_libre",
            primitive_geometrique="point",
            geometrie=GeometriePoint(type="point", x=6, y=8),
        ),
    )
    return scenario, a, b


def test_distance_vol_oiseau_par_defaut(session, contexte):
    scenario, a, b = contexte
    flux = flux_service.creer_flux(
        session,
        scenario.id,
        FluxCreate(type_flux_id="nourriture", source_id=a.id, destination_id=b.id),
    )
    assert flux_service.calculer_distance(session, flux) == pytest.approx(10)


def test_distance_derivee_du_chemin(session, contexte):
    scenario, a, b = contexte
    chemin = elements_service.creer_element(
        session,
        scenario.id,
        ElementCreate(
            type_catalogue="chemin",
            primitive_geometrique="ligne",
            geometrie=GeometrieLigne(type="ligne", points=[[0, 0], [0, 8], [6, 8]]),
        ),
    )
    flux = flux_service.creer_flux(
        session,
        scenario.id,
        FluxCreate(
            type_flux_id="nourriture", source_id=a.id, destination_id=b.id, chemin_id=chemin.id
        ),
    )
    # Longueur du tracé réel (14) et non vol d'oiseau (10) — spec 7.1.
    assert flux_service.calculer_distance(session, flux) == pytest.approx(14)


def test_type_obligatoire(session, contexte):
    scenario, a, b = contexte
    with pytest.raises(ValueError):
        FluxCreate(source_id=a.id, destination_id=b.id)


def test_chemin_doit_etre_une_ligne(session, contexte):
    scenario, a, b = contexte
    with pytest.raises(ValidationMetierError):
        flux_service.creer_flux(
            session,
            scenario.id,
            FluxCreate(
                type_flux_id="compost", source_id=a.id, destination_id=b.id, chemin_id=a.id
            ),
        )


def test_annualisation_temps_travail(session, contexte):
    scenario, a, b = contexte
    flux = flux_service.creer_flux(
        session,
        scenario.id,
        FluxCreate(
            type_flux_id="compost",
            source_id=a.id,
            destination_id=b.id,
            temps_travail_valeur=2,
            temps_travail_periode="semaine",
        ),
    )
    assert flux_service.annualiser_temps_travail(flux) == pytest.approx(104)
