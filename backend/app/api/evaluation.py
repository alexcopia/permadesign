from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_session
from ..dependencies import get_evaluation_port
from ..ports.evaluation import EvaluationServicePort
from ..schemas.evaluation import EvaluationPreview
from ..services import evaluation as service

router = APIRouter(tags=["evaluation"])


@router.get("/scenarios/{scenario_id}/evaluation-preview", response_model=EvaluationPreview)
async def apercu_evaluation(
    scenario_id: int,
    session: Session = Depends(get_session),
    port: EvaluationServicePort = Depends(get_evaluation_port),
):
    return await service.apercu_evaluation(session, port, scenario_id)
