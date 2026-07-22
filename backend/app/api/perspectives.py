from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_session
from ..schemas.perspective import (
    PerspectiveCreate,
    PerspectiveOut,
    PerspectiveRestore,
    PerspectiveUpdate,
)
from ..services import perspectives as service

router = APIRouter(tags=["perspectives"])


@router.post("/scenarios/{scenario_id}/perspectives", response_model=PerspectiveOut, status_code=201)
def creer_perspective(
    scenario_id: int, data: PerspectiveCreate, session: Session = Depends(get_session)
):
    return service.serialiser(session, service.creer(session, scenario_id, data))


@router.post("/scenarios/{scenario_id}/perspectives/restore", response_model=PerspectiveOut, status_code=201)
def restaurer_perspective(
    scenario_id: int, data: PerspectiveRestore, session: Session = Depends(get_session)
):
    return service.serialiser(session, service.restaurer(session, scenario_id, data))


@router.get("/scenarios/{scenario_id}/perspectives", response_model=list[PerspectiveOut])
def lister_perspectives(scenario_id: int, session: Session = Depends(get_session)):
    return [service.serialiser(session, p) for p in service.lister(session, scenario_id)]


@router.put("/perspectives/{perspective_id}", response_model=PerspectiveOut)
def renommer_perspective(
    perspective_id: int, data: PerspectiveUpdate, session: Session = Depends(get_session)
):
    return service.serialiser(session, service.renommer(session, perspective_id, data.nom))


@router.delete("/perspectives/{perspective_id}", status_code=204)
def supprimer_perspective(perspective_id: int, session: Session = Depends(get_session)):
    service.supprimer(session, perspective_id)


@router.post("/perspectives/{perspective_id}/elements/{element_id}", response_model=PerspectiveOut)
def ajouter_element(
    perspective_id: int, element_id: int, session: Session = Depends(get_session)
):
    return service.serialiser(session, service.ajouter_element(session, perspective_id, element_id))


@router.delete("/perspectives/{perspective_id}/elements/{element_id}", response_model=PerspectiveOut)
def retirer_element(
    perspective_id: int, element_id: int, session: Session = Depends(get_session)
):
    return service.serialiser(session, service.retirer_element(session, perspective_id, element_id))
