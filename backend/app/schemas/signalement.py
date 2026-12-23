from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict


# intermediaire : une zone de plus, sur l'intersection ; abouter : chaque zone perd la
# moitié du chevauchement ; soustraire : la grande perd la forme de la petite.
SolutionChevauchement = Literal["intermediaire", "abouter", "soustraire"]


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
    # Chevauchement en attente : ce qui peut s'appliquer, d'après les zones actuelles
    # (vide : elles ne se chevauchent plus), et la zone dont « soustraire » retirerait l'autre.
    solutions: list[SolutionChevauchement] = []
    zone_englobante_id: int | None = None


class ResolutionRequest(BaseModel):
    # 'appliquer' exécute la proposition (changement de zone, solution choisie d'un
    # chevauchement) ; 'ignorer' clôt le signalement sans action.
    action: Literal["appliquer", "ignorer"]
    solution: SolutionChevauchement | None = None
