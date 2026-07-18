from abc import ABC, abstractmethod

from ..models import Scenario
from ..schemas.evaluation import EvaluationPreview


class EvaluationServicePort(ABC):
    @abstractmethod
    async def get_preview(self, scenario: Scenario) -> EvaluationPreview: ...
