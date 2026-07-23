from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import PartageScenario, Scenario
from . import utilisateurs
from .erreurs import IntrouvableError, ValidationMetierError


def lister(scenario: Scenario) -> list[dict]:
    return [
        {"user_id": p.user_id, "email": p.user.email, "nom": p.user.nom, "role": p.role}
        for p in scenario.partages
    ]


def ajouter(session: Session, scenario: Scenario, email: str, role: str) -> dict:
    cible = utilisateurs.obtenir_par_email(session, email)
    if cible is None:
        raise IntrouvableError(f"Aucun utilisateur avec l'email {email}")
    if cible.id == scenario.owner_id:
        raise ValidationMetierError("Le propriétaire a déjà tous les droits")
    existant = session.scalars(
        select(PartageScenario).where(
            PartageScenario.scenario_id == scenario.id,
            PartageScenario.user_id == cible.id,
        )
    ).first()
    if existant is not None:
        existant.role = role
    else:
        session.add(PartageScenario(scenario_id=scenario.id, user_id=cible.id, role=role))
    session.flush()
    return {"user_id": cible.id, "email": cible.email, "nom": cible.nom, "role": role}


def retirer(session: Session, scenario: Scenario, user_id: int) -> None:
    existant = session.scalars(
        select(PartageScenario).where(
            PartageScenario.scenario_id == scenario.id,
            PartageScenario.user_id == user_id,
        )
    ).first()
    if existant is not None:
        session.delete(existant)
        session.flush()


def definir_visibilite(session: Session, scenario: Scenario, visibilite: str) -> None:
    scenario.visibilite = visibilite
    session.flush()
