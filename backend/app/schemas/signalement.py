from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict


class SignalementOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    scenario_id: int
    element_id: int | None
    type: Literal["divergence_zone", "chevauchement_zones"]
    message: str
    proposition: dict
    statut: Literal["en_attente", "resolu", "ignore"]
    timestamp: datetime


class ResolutionRequest(BaseModel):
    # 'appliquer' exécute la proposition (changement de zone, création de zone
    # intermédiaire...) ; 'ignorer' clôt le signalement sans action.
    action: Literal["appliquer", "ignorer"]
