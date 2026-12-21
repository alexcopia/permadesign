from pydantic import BaseModel, Field

from .caracterisation import CaracterisationMeta

TEXTURES = (
    "sableuse",
    "limono-sableuse",
    "limoneuse",
    "limono-argileuse",
    "argileuse",
    "argilo-calcaire",
)
DRAINAGES = ("bon", "moyen", "faible")


class PedologieSaisie(BaseModel):
    """Sol d'un terrain, au sens d'une Unité Typologique de Sol (UTS, référentiel
    régional pédologique) ; aussi le corps de la saisie manuelle."""

    unite_typologique: str = Field(min_length=1, max_length=120)  # ex. « Luvisol limoneux »
    texture: str = Field(min_length=1, max_length=40)  # voir TEXTURES (indicatif)
    ph: float = Field(ge=3, le=10)
    profondeur_cm: int = Field(ge=0, le=500)  # épaisseur de sol exploitable
    reserve_utile_mm: float = Field(ge=0, le=400)  # eau disponible pour les plantes
    drainage: str = Field(min_length=1, max_length=20)  # voir DRAINAGES (indicatif)
    matiere_organique_pct: float = Field(ge=0, le=100)


class PedologieOut(PedologieSaisie, CaracterisationMeta):
    """Pédologie d'un terrain."""
