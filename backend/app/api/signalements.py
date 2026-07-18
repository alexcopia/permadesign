from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_session
from ..schemas.signalement import ResolutionRequest, SignalementOut
from ..services import signalements as service

router = APIRouter(tags=["signalements"])


@router.get("/scenarios/{scenario_id}/signalements", response_model=list[SignalementOut])
def lister_signalements(scenario_id: int, session: Session = Depends(get_session)):
    return service.lister(session, scenario_id)


@router.post("/signalements/{signalement_id}/resoudre", response_model=SignalementOut)
def resoudre_signalement(
    signalement_id: int, data: ResolutionRequest, session: Session = Depends(get_session)
):
    return service.resoudre(session, signalement_id, data.action)
