from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Element, Perspective
from ..schemas.perspective import PerspectiveCreate, PerspectiveRestore
from .erreurs import IntrouvableError, ValidationMetierError
from .scenarios import obtenir_scenario


def lister(session: Session, scenario_id: int) -> list[Perspective]:
    obtenir_scenario(session, scenario_id)
    return list(
        session.scalars(
            select(Perspective).where(Perspective.scenario_id == scenario_id).order_by(Perspective.id)
        )
    )


def obtenir(session: Session, perspective_id: int) -> Perspective:
    perspective = session.get(Perspective, perspective_id)
    if perspective is None:
        raise IntrouvableError(f"Perspective {perspective_id} introuvable")
    return perspective


def creer(session: Session, scenario_id: int, data: PerspectiveCreate) -> Perspective:
    obtenir_scenario(session, scenario_id)
    perspective = Perspective(scenario_id=scenario_id, nom=data.nom, element_ids=[])
    session.add(perspective)
    session.flush()
    return perspective


def renommer(session: Session, perspective_id: int, nom: str) -> Perspective:
    perspective = obtenir(session, perspective_id)
    perspective.nom = nom
    session.flush()
    return perspective


def supprimer(session: Session, perspective_id: int) -> None:
    session.delete(obtenir(session, perspective_id))
    session.flush()


def restaurer(session: Session, scenario_id: int, data: PerspectiveRestore) -> Perspective:
    """Réinsère une perspective supprimée avec son id d'origine (annulation)."""
    obtenir_scenario(session, scenario_id)
    perspective = Perspective(
        id=data.id, scenario_id=scenario_id, nom=data.nom, element_ids=data.element_ids
    )
    session.add(perspective)
    session.flush()
    return perspective


def _valider_element(session: Session, perspective: Perspective, element_id: int) -> None:
    element = session.get(Element, element_id)
    if element is None:
        raise IntrouvableError(f"Élément {element_id} introuvable")
    scenario = obtenir_scenario(session, perspective.scenario_id)
    if element.scenario_id != perspective.scenario_id and element.terrain_id != scenario.terrain_id:
        raise ValidationMetierError(
            "L'élément n'appartient pas au scénario de la perspective"
        )


def ajouter_element(session: Session, perspective_id: int, element_id: int) -> Perspective:
    perspective = obtenir(session, perspective_id)
    _valider_element(session, perspective, element_id)
    if element_id not in perspective.element_ids:
        perspective.element_ids = [*perspective.element_ids, element_id]
        session.flush()
    return perspective


def retirer_element(session: Session, perspective_id: int, element_id: int) -> Perspective:
    perspective = obtenir(session, perspective_id)
    if element_id in perspective.element_ids:
        perspective.element_ids = [i for i in perspective.element_ids if i != element_id]
        session.flush()
    return perspective


def serialiser(session: Session, perspective: Perspective) -> dict:
    """Filtre les ids d'éléments supprimés entretemps."""
    existants = {
        e.id
        for e in session.scalars(
            select(Element).where(Element.id.in_(perspective.element_ids or []))
        )
    }
    return {
        "id": perspective.id,
        "scenario_id": perspective.scenario_id,
        "nom": perspective.nom,
        "element_ids": [i for i in (perspective.element_ids or []) if i in existants],
    }
