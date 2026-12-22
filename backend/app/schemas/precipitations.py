from typing import Annotated

from pydantic import BaseModel, Field, field_validator

from .caracterisation import CaracterisationMeta

# Cumuls de janvier à décembre (mm).
Mensuelles = Annotated[
    list[Annotated[float, Field(ge=0, le=5000)]], Field(min_length=12, max_length=12)
]


class PrecipitationsSaisie(BaseModel):
    """Cumuls mensuels de pluie d'un terrain ; aussi le corps de la saisie manuelle,
    qui prime sur l'estimation."""

    moyennes: Mensuelles
    decennales: Mensuelles  # dépassées en moyenne une année sur 10
    centennales: Mensuelles  # une année sur 100
    # D'où viennent les données, et ce qui a été modifié à la main.
    reference: str = Field(default="", max_length=2000)

    @field_validator("moyennes")
    @classmethod
    def _annee_plausible(cls, v: list[float]) -> list[float]:
        # Même borne que la pluie annuelle du climat, qui en découle.
        if sum(v) > 15000:
            raise ValueError("plus de 15 000 mm par an")
        return v


class PrecipitationsOut(PrecipitationsSaisie, CaracterisationMeta):
    pass
