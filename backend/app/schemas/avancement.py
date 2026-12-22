from typing import Literal

from pydantic import BaseModel, ConfigDict


class AvancementOut(BaseModel):
    """Où en est un calcul long du scénario."""

    model_config = ConfigDict(from_attributes=True)

    etape: Literal["trace", "terrassement"]
    # Baissières déjà tracées, ou ouvrages dont le terrassement est calculé.
    fait: int
    # Inconnu pendant le tracé.
    total: int | None
    # Surface des zones de baissières concernées.
    surface_m2: float | None
