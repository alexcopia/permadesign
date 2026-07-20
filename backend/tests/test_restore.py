from app.models import Scenario, Terrain
from app.schemas.element import ElementCreate, ElementRestore
from app.schemas.geometrie import GeometriePoint
from app.services import elements as service


def _scenario(session):
    terrain = Terrain(nom="T", ancrage_lat=47.0, ancrage_lon=-0.8)
    session.add(terrain)
    session.flush()
    scenario = Scenario(terrain_id=terrain.id, nom="S")
    session.add(scenario)
    session.flush()
    return scenario


def test_restauration_conserve_id_et_donnees(session):
    scenario = _scenario(session)
    cree = service.creer_element(
        session,
        scenario.id,
        ElementCreate(
            type_catalogue="guilde",
            primitive_geometrique="point",
            geometrie=GeometriePoint(type="point", x=3, y=4),
            nom="G",
            attributs={"categorie_guilde": "nourriciere"},
        ),
    )
    ancien_id = cree.id
    donnees = service.serialiser(cree)
    service.supprimer_element(session, ancien_id)

    restaure = service.restaurer_element(
        session, scenario.id, ElementRestore(**donnees)
    )
    assert restaure.id == ancien_id
    assert restaure.nom == "G"
    assert restaure.attributs == {"categorie_guilde": "nourriciere"}
    assert restaure.geometrie == {"type": "point", "x": 3.0, "y": 4.0}


def test_restauration_flux_conserve_id(session):
    from app.schemas.flux import FluxCreate, FluxRestore
    from app.schemas.geometrie import GeometriePoint
    from app.services import flux as flux_service

    scenario = _scenario(session)
    a = service.creer_element(
        session, scenario.id,
        ElementCreate(type_catalogue="guilde", primitive_geometrique="point",
                      geometrie=GeometriePoint(type="point", x=0, y=0)),
    )
    b = service.creer_element(
        session, scenario.id,
        ElementCreate(type_catalogue="element_libre", primitive_geometrique="point",
                      geometrie=GeometriePoint(type="point", x=5, y=5)),
    )
    flux = flux_service.creer_flux(
        session, scenario.id,
        FluxCreate(type_flux_id="compost", source_id=a.id, destination_id=b.id),
    )
    fid, donnees = flux.id, flux_service.serialiser(session, flux, 0.4)
    flux_service.supprimer_flux(session, fid)
    restaure = flux_service.restaurer_flux(session, scenario.id, FluxRestore(**donnees))
    assert restaure.id == fid and restaure.type_flux_id == "compost"


def test_restauration_perspective_conserve_id_et_membres(session):
    from app.schemas.perspective import PerspectiveCreate, PerspectiveRestore
    from app.services import perspectives as psp

    scenario = _scenario(session)
    p = psp.creer(session, scenario.id, PerspectiveCreate(nom="X"))
    pid = p.id
    p.element_ids = [1, 2]
    donnees = psp.serialiser(session, p)
    donnees["element_ids"] = [1, 2]
    psp.supprimer(session, pid)
    restaure = psp.restaurer(session, scenario.id, PerspectiveRestore(id=pid, nom="X", element_ids=[7]))
    assert restaure.id == pid and restaure.element_ids == [7]


def test_restauration_annotation_conserve_id(session):
    from app.schemas.annotation import AnnotationCreate, AnnotationRestore
    from app.schemas.geometrie import GeometriePoint
    from app.services import annotations as ann

    scenario = _scenario(session)
    e = service.creer_element(
        session, scenario.id,
        ElementCreate(type_catalogue="guilde", primitive_geometrique="point",
                      geometrie=GeometriePoint(type="point", x=0, y=0)),
    )
    a = ann.creer(session, scenario.id, AnnotationCreate(element_id=e.id, texte="# T"))
    aid = a.id
    ann.supprimer(session, aid)
    restaure = ann.restaurer(
        session, scenario.id,
        AnnotationRestore(id=aid, element_id=e.id, texte="# T", offset_x=4, offset_y=-2, visible=False),
    )
    assert restaure.id == aid and restaure.texte == "# T" and restaure.visible is False
