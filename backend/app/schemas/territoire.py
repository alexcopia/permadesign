from typing import Literal

from pydantic import BaseModel, Field


class _TerrainResume(BaseModel):
    id: int
    code: str
    nom: str
    surface_m2: float
    mien: bool
    proprietaire: str | None


class TerrainCandidatOut(_TerrainResume):
    """Terrain intégré au territoire, ou qui peut l'être."""

    part_incluse: float  # 0..1, part de sa surface dans les limites du territoire
    entier: bool
    integre: bool


class TerritoireDuTerrainOut(_TerrainResume):
    accessible: bool


class IntegrationRequest(BaseModel):
    terrain_ids: list[int] = Field(min_length=1)


class OmbresRequest(BaseModel):
    saison: Literal["Hiver", "Équinoxe", "Été"] = "Hiver"
    # À l'ombre au moins cette part du jour.
    part_jour_pct: float = Field(default=50, ge=10, le=100)


class OmbresOut(BaseModel):
    """De quoi annuler le calcul."""

    creees: list[int]
    supprimees: list[int]
