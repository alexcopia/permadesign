from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_session
from ..schemas.element import ElementCreate, ElementOut, ElementUpdate
from ..services import elements as service

router = APIRouter(tags=["elements"])


@router.post("/scenarios/{scenario_id}/elements", response_model=ElementOut, status_code=201)
def creer_element(scenario_id: int, data: ElementCreate, session: Session = Depends(get_session)):
    return service.creer_element(session, scenario_id, data)


@router.put("/elements/{element_id}", response_model=ElementOut)
def modifier_element(element_id: int, data: ElementUpdate, session: Session = Depends(get_session)):
    return service.modifier_element(session, element_id, data)


@router.delete("/elements/{element_id}", status_code=204)
def supprimer_element(element_id: int, session: Session = Depends(get_session)):
    service.supprimer_element(session, element_id)
