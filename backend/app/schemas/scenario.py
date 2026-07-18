from pydantic import BaseModel, ConfigDict, Field

from .element import ElementOut


class ScenarioCreate(BaseModel):
    nom: str = Field(min_length=1)


class ScenarioOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    terrain_id: int
    nom: str


class ScenarioDetailOut(ScenarioOut):
    elements: list[ElementOut]
