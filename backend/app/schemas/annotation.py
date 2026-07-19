from pydantic import BaseModel, ConfigDict


class AnnotationCreate(BaseModel):
    element_id: int
    texte: str = "Nouvelle annotation"


class AnnotationUpdate(BaseModel):
    texte: str | None = None
    offset_x: float | None = None
    offset_y: float | None = None
    visible: bool | None = None


class AnnotationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    scenario_id: int
    element_id: int
    texte: str
    offset_x: float
    offset_y: float
    visible: bool
