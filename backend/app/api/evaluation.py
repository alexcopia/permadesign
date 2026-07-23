from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_session
from ..dependencies import (
    exiger_lecture_scenario,
    exiger_role_editeur_scenario,
    get_evaluation_port,
)
from ..ports.evaluation import EvaluationServicePort
from ..schemas.evaluation import IndicateursOut, IndicateursRequest, NotationOut
from ..services import evaluation as service

router = APIRouter(tags=["evaluation"])


@router.post(
    "/scenarios/{scenario_id}/indicateurs",
    response_model=IndicateursOut,
    dependencies=[Depends(exiger_lecture_scenario)],
)
async def indicateurs_legers(
    scenario_id: int,
    data: IndicateursRequest,
    session: Session = Depends(get_session),
    port: EvaluationServicePort = Depends(get_evaluation_port),
):
    return await service.indicateurs(session, port, scenario_id, data.sequence)


@router.post(
    "/scenarios/{scenario_id}/notation",
    response_model=NotationOut,
    status_code=201,
    dependencies=[Depends(exiger_role_editeur_scenario)],
)
async def noter_scenario(
    scenario_id: int,
    session: Session = Depends(get_session),
    port: EvaluationServicePort = Depends(get_evaluation_port),
):
    return await service.noter(session, port, scenario_id)


@router.get(
    "/scenarios/{scenario_id}/notations",
    response_model=list[NotationOut],
    dependencies=[Depends(exiger_lecture_scenario)],
)
def lister_notations(scenario_id: int, session: Session = Depends(get_session)):
    return service.lister_notations(session, scenario_id)
