from ..models import Scenario
from ..ports.evaluation import EvaluationServicePort
from ..schemas.evaluation import EvaluationPreview


class EvaluationServiceMock(EvaluationServicePort):
    async def get_preview(self, scenario: Scenario) -> EvaluationPreview:
        return EvaluationPreview(financier=1200, ecologique="B", autonomie=0.4)
