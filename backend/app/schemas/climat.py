from pydantic import BaseModel, Field

from .caracterisation import CaracterisationMeta


class ClimatSaisie(BaseModel):
    """Valeurs climatiques d'un terrain (normales annuelles indicatives) ; aussi
    le corps de la saisie manuelle, qui prime sur l'estimation."""

    zone: str = Field(min_length=1, max_length=80)  # ex. « Océanique altéré »
    code_koppen: str = Field(min_length=1, max_length=8)  # Köppen-Geiger (Cfb, Csa…)
    rusticite_usda: str = Field(min_length=1, max_length=8)  # zone USDA (ex. « 8b »)
    temperature_moyenne_c: float = Field(ge=-40, le=40)
    precipitations_mm: float = Field(ge=0, le=15000)
    jours_de_gel: int = Field(ge=0, le=366)


class ClimatOut(ClimatSaisie, CaracterisationMeta):
    """Zone climatique d'un terrain."""

    altitude_m: float | None = None  # altitude retenue (moyenne du relief importé)
