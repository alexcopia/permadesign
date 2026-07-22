from pydantic import BaseModel, ConfigDict, Field


class PerspectiveCreate(BaseModel):
    nom: str = Field(min_length=1)


class PerspectiveUpdate(BaseModel):
    nom: str = Field(min_length=1)


class PerspectiveRestore(BaseModel):
    id: int
    nom: str
    element_ids: list[int] = Field(default_factory=list)


class PerspectiveOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    scenario_id: int
    nom: str
    element_ids: list[int]
