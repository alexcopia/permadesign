from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import SESSION
from ..dependencies import exiger_editeur_via_signalement, exiger_lecture_scenario
from ..schemas.signalement import ResolutionRequest, SignalementOut
from ..services import signalements as service

router = APIRouter(tags=["signalements"])


@router.get(
    "/scenarios/{scenario_id}/signalements",
    response_model=list[SignalementOut],
    dependencies=[Depends(exiger_lecture_scenario)],
)
def lister_signalements(scenario_id: int, session: Session = SESSION):
    return [service.decrire(session, s) for s in service.lister(session, scenario_id)]


@router.post(
    "/signalements/{signalement_id}/resoudre",
    response_model=SignalementOut,
    dependencies=[Depends(exiger_editeur_via_signalement)],
)
def resoudre_signalement(
    signalement_id: int, data: ResolutionRequest, session: Session = SESSION
):
    return service.decrire(session, service.resoudre(session, signalement_id, data.action, data.solution))
