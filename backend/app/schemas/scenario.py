from pydantic import BaseModel, ConfigDict, Field

from .annotation import AnnotationOut
from .element import ElementOut
from .flux import FluxOut
from .perspective import PerspectiveOut


class ScenarioCreate(BaseModel):
    nom: str = Field(min_length=1)


class ScenarioOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    terrain_id: int
    nom: str
    modele_evaluation: str | None
    version_evaluation: str | None


class ScenarioDetailOut(ScenarioOut):
    # Éléments du scénario + éléments préexistants (CMP) hérités du Terrain (spec 9).
    elements: list[ElementOut]
    flux: list[FluxOut]
    perspectives: list[PerspectiveOut]
    annotations: list[AnnotationOut]
    nb_signalements_en_attente: int


class DupliquerRequest(BaseModel):
    nom: str = Field(min_length=1)
