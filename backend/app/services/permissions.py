"""Rôle effectif d'un utilisateur sur un scénario et filtrage de visibilité.

Modèle centré sur le scénario (spec habilitation) :
- `owner`  : propriétaire du scénario (contrôle total, partage, visibilité).
- `editor` : partagé en édition (mode design).
- `viewer` : partagé en lecture, ou scénario public.
- `None`   : aucun accès (→ 403).

Les fonctions restent agnostiques du HTTP ; les gardes (dependencies.py)
traduisent en 401/403.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import PartageScenario, Scenario, Terrain, User


def role_effectif(session: Session, scenario: Scenario, user: User) -> str | None:
    if user.scenario_ouvert is not None:  # venu par un lien de lecture
        return "viewer" if scenario.id == user.scenario_ouvert else None
    # Filet de sécurité pour d'éventuelles données sans propriétaire.
    if scenario.owner_id is None or scenario.owner_id == user.id:
        return "owner"
    partage = session.scalars(
        select(PartageScenario).where(
            PartageScenario.scenario_id == scenario.id,
            PartageScenario.user_id == user.id,
        )
    ).first()
    if partage is not None:
        return partage.role
    if scenario.visibilite == "public":
        return "viewer"
    return None


def peut_lire(session: Session, scenario: Scenario, user: User) -> bool:
    return role_effectif(session, scenario, user) is not None


def peut_editer(session: Session, scenario: Scenario, user: User) -> bool:
    return role_effectif(session, scenario, user) in ("owner", "editor")


def est_proprietaire(session: Session, scenario: Scenario, user: User) -> bool:
    return role_effectif(session, scenario, user) == "owner"


def terrain_visible(session: Session, terrain: Terrain, user: User) -> bool:
    if terrain.owner_id is None or terrain.owner_id == user.id:
        return True
    return any(peut_lire(session, s, user) for s in terrain.scenarios)


def peut_editer_terrain(session: Session, terrain: Terrain, user: User) -> bool:
    """Propriété du terrain (édition des éléments préexistants CMP)."""
    return terrain.owner_id is None or terrain.owner_id == user.id
