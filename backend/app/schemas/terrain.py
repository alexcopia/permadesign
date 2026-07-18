from pydantic import BaseModel, ConfigDict, Field


class TerrainCreate(BaseModel):
    nom: str = Field(min_length=1)
    ancrage_lat: float = Field(ge=-90, le=90)
    ancrage_lon: float = Field(ge=-180, le=180)


class TerrainOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    nom: str
    ancrage_lat: float
    ancrage_lon: float
    taille_cellule_m: float
