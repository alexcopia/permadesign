from typing import Literal

from pydantic import BaseModel, ConfigDict

from .geometrie import Geometrie

TypeCatalogue = Literal["guilde", "mare", "poulailler", "chemin"]
PrimitiveGeometrique = Literal["point", "cercle", "ellipse", "polygone", "ligne"]


class ElementCreate(BaseModel):
    type_catalogue: TypeCatalogue
    primitive_geometrique: PrimitiveGeometrique
    geometrie: Geometrie
    nom: str | None = None


class ElementUpdate(BaseModel):
    geometrie: Geometrie | None = None
    nom: str | None = None


class ElementOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    scenario_id: int
    type_catalogue: TypeCatalogue
    primitive_geometrique: PrimitiveGeometrique
    geometrie: Geometrie
    nom: str | None
