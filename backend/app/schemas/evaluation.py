from pydantic import BaseModel


class EvaluationPreview(BaseModel):
    financier: float
    ecologique: str
    autonomie: float
