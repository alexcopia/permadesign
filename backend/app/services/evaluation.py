from sqlalchemy.orm import Session

from ..ports.evaluation import EvaluationServicePort
from ..schemas.evaluation import EvaluationPreview
from .scenarios import obtenir_scenario


async def apercu_evaluation(
    session: Session, port: EvaluationServicePort, scenario_id: int
) -> EvaluationPreview:
    scenario = obtenir_scenario(session, scenario_id)
    return await port.get_preview(scenario)
