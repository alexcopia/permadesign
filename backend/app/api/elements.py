from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import SESSION
from ..dependencies import (
    exiger_editeur_scenario,
    exiger_editeur_via_element,
    exiger_editeur_via_element_supprime,
    exiger_lecture_via_element,
    get_climat_port,
    get_pedologie_port,
    get_rendement_port,
)
from ..ports.climat import ClimatPort
from ..ports.pedologie import PedologiePort
from ..ports.rendement import RendementPort
from ..schemas.element import (
    CaptureTerrainCreate,
    EcartOut,
    ElementCreate,
    ElementOut,
    ElementUpdate,
    GenerationBaissieresOut,
    GeometrieSnapshotOut,
    RegrouperRequest,
    RendementEstimation,
    RendementManuel,
    RendementSnapshotOut,
)
from ..services import elements as service
from ..services import generation_baissieres
from ..services import rendement as rendement_service

router = APIRouter(tags=["elements"])


@router.post(
    "/scenarios/{scenario_id}/elements",
    response_model=ElementOut,
    status_code=201,
    dependencies=[Depends(exiger_editeur_scenario)],
)
def creer_element(scenario_id: int, data: ElementCreate, session: Session = SESSION):
    return service.serialiser(service.creer_element(session, scenario_id, data))


@router.post(
    "/scenarios/{scenario_id}/elements/regrouper",
    response_model=ElementOut,
    status_code=201,
    dependencies=[Depends(exiger_editeur_scenario)],
)
def regrouper_elements(
    scenario_id: int, data: RegrouperRequest, session: Session = SESSION
):
    return service.serialiser(service.regrouper(session, scenario_id, data))


@router.put(
    "/elements/{element_id}",
    response_model=ElementOut,
    dependencies=[Depends(exiger_editeur_via_element)],
)
def modifier_element(element_id: int, data: ElementUpdate, session: Session = SESSION):
    return service.serialiser(service.modifier_element(session, element_id, data))


@router.delete(
    "/elements/{element_id}",
    status_code=204,
    dependencies=[Depends(exiger_editeur_via_element)],
)
def supprimer_element(element_id: int, session: Session = SESSION):
    service.supprimer_element(session, element_id)


@router.post(
    "/elements/{element_id}/restore",
    response_model=ElementOut,
    status_code=201,
    dependencies=[Depends(exiger_editeur_via_element_supprime)],
)
def restaurer_element(element_id: int, session: Session = SESSION):
    """Annule la suppression d'un élément : il revient tel qu'il était."""
    return service.serialiser(service.restaurer_element(session, element_id))


@router.post(
    "/elements/{element_id}/baissieres",
    response_model=GenerationBaissieresOut,
    status_code=201,
    dependencies=[Depends(exiger_editeur_via_element)],
)
def generer_baissieres(element_id: int, ecraser_retouches: bool = False, session: Session = SESSION):
    """Trace (ou retrace) les baissières d'une zone sur le relief du design. 409 si
    des baissières retouchées à la main seraient remplacées, sauf confirmation."""
    return generation_baissieres.generer(session, element_id, ecraser_retouches)


@router.post(
    "/elements/{element_id}/captures-terrain",
    response_model=GeometrieSnapshotOut,
    status_code=201,
    dependencies=[Depends(exiger_editeur_via_element)],
)
def ajouter_capture(
    element_id: int, data: CaptureTerrainCreate, session: Session = SESSION
):
    return service.ajouter_capture_terrain(session, element_id, data)


@router.get(
    "/elements/{element_id}/captures-terrain",
    response_model=list[GeometrieSnapshotOut],
    dependencies=[Depends(exiger_lecture_via_element)],
)
def lister_captures(element_id: int, session: Session = SESSION):
    element = service.obtenir_element(session, element_id)
    return sorted(
        (s for s in element.geometrie_snapshots if s.stade == "verifie_terrain"),
        key=lambda s: s.timestamp,
        reverse=True,
    )


@router.get(
    "/elements/{element_id}/ecart",
    response_model=EcartOut,
    dependencies=[Depends(exiger_lecture_via_element)],
)
def obtenir_ecart(element_id: int, session: Session = SESSION):
    return service.calculer_ecart_element(session, element_id)


@router.post(
    "/elements/{element_id}/rendement/estimer",
    response_model=RendementSnapshotOut,
    status_code=201,
    dependencies=[Depends(exiger_editeur_via_element)],
)
async def estimer_rendement(
    element_id: int,
    data: RendementEstimation,
    session: Session = SESSION,
    port: RendementPort = Depends(get_rendement_port),
    climat: ClimatPort = Depends(get_climat_port),
    pedologie: PedologiePort = Depends(get_pedologie_port),
):
    return await rendement_service.estimer(
        session, port, element_id, data, climat_port=climat, pedologie_port=pedologie
    )


@router.post(
    "/elements/{element_id}/rendement",
    response_model=RendementSnapshotOut,
    status_code=201,
    dependencies=[Depends(exiger_editeur_via_element)],
)
def rendement_manuel(
    element_id: int, data: RendementManuel, session: Session = SESSION
):
    return rendement_service.enregistrer_manuel(session, element_id, data)


@router.get(
    "/elements/{element_id}/rendement",
    response_model=list[RendementSnapshotOut],
    dependencies=[Depends(exiger_lecture_via_element)],
)
def historique_rendement(element_id: int, session: Session = SESSION):
    return rendement_service.historique(session, element_id)
