"""Verrou d'édition : un seul éditeur actif par scénario à la fois.

Le verrou est matérialisé par `Scenario.editeur_actif_id` + `verrou_battement`.
Il est considéré périmé au-delà de `VERROU_TTL_S` sans battement (onglet fermé
sans libération), et peut alors être repris librement. Le propriétaire peut
toujours préempter (reprendre la main) même sur un verrou frais.
"""

from datetime import datetime, timezone

from sqlalchemy.orm import Session

from ..config import VERROU_TTL_S
from ..models import Scenario, User, maintenant


def _aware(dt: datetime | None) -> datetime | None:
    # SQLite renvoie des datetimes naïfs même en DateTime(timezone=True).
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def perime(scenario: Scenario, now: datetime) -> bool:
    battement = _aware(scenario.verrou_battement)
    if scenario.editeur_actif_id is None or battement is None:
        return True
    return (now - battement).total_seconds() > VERROU_TTL_S


def detient(scenario: Scenario, user: User, now: datetime | None = None) -> bool:
    now = now or maintenant()
    return scenario.editeur_actif_id == user.id and not perime(scenario, now)


def etat(scenario: Scenario, user: User, now: datetime | None = None) -> dict:
    now = now or maintenant()
    libre = perime(scenario, now)
    tenant = None if libre else scenario.editeur_actif
    return {
        "editeur_actif": {"id": tenant.id, "nom": tenant.nom} if tenant else None,
        "je_suis_editeur": bool(tenant and tenant.id == user.id),
        "maj_externe_le": scenario.maj_externe_le,
        "maj_externe_resume": scenario.maj_externe_resume,
    }


def acquerir(session: Session, scenario: Scenario, user: User, est_proprietaire: bool) -> dict:
    now = maintenant()
    libre = perime(scenario, now)
    if libre or scenario.editeur_actif_id == user.id or est_proprietaire:
        # Libre, déjà à moi, ou préemption par le propriétaire.
        scenario.editeur_actif_id = user.id
        scenario.verrou_battement = now
        session.flush()
        return {"accorde": True, **etat(scenario, user, now)}
    return {"accorde": False, **etat(scenario, user, now)}


def battre(session: Session, scenario: Scenario, user: User) -> dict:
    now = maintenant()
    if detient(scenario, user, now):
        scenario.verrou_battement = now
        session.flush()
        return {"detenu": True, **etat(scenario, user, now)}
    # Perdu (préempté ou périmé repris par un autre).
    return {"detenu": False, **etat(scenario, user, now)}


def liberer(session: Session, scenario: Scenario, user: User) -> None:
    if scenario.editeur_actif_id == user.id:
        scenario.editeur_actif_id = None
        scenario.verrou_battement = None
        session.flush()
