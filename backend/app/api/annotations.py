from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_session
from ..dependencies import exiger_editeur_scenario, exiger_editeur_via_annotation
from ..schemas.annotation import (
    AnnotationCreate,
    AnnotationOut,
    AnnotationRestore,
    AnnotationUpdate,
)
from ..services import annotations as service

router = APIRouter(tags=["annotations"])


@router.post(
    "/scenarios/{scenario_id}/annotations",
    response_model=AnnotationOut,
    status_code=201,
    dependencies=[Depends(exiger_editeur_scenario)],
)
def creer_annotation(
    scenario_id: int, data: AnnotationCreate, session: Session = Depends(get_session)
):
    return service.creer(session, scenario_id, data)


@router.post(
    "/scenarios/{scenario_id}/annotations/restore",
    response_model=AnnotationOut,
    status_code=201,
    dependencies=[Depends(exiger_editeur_scenario)],
)
def restaurer_annotation(
    scenario_id: int, data: AnnotationRestore, session: Session = Depends(get_session)
):
    return service.restaurer(session, scenario_id, data)


@router.put(
    "/annotations/{annotation_id}",
    response_model=AnnotationOut,
    dependencies=[Depends(exiger_editeur_via_annotation)],
)
def modifier_annotation(
    annotation_id: int, data: AnnotationUpdate, session: Session = Depends(get_session)
):
    return service.modifier(session, annotation_id, data)


@router.delete(
    "/annotations/{annotation_id}",
    status_code=204,
    dependencies=[Depends(exiger_editeur_via_annotation)],
)
def supprimer_annotation(annotation_id: int, session: Session = Depends(get_session)):
    service.supprimer(session, annotation_id)
