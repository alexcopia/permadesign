from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Annotation, Element
from ..schemas.annotation import AnnotationCreate, AnnotationUpdate
from .erreurs import IntrouvableError, ValidationMetierError
from .scenarios import obtenir_scenario


def lister(session: Session, scenario_id: int) -> list[Annotation]:
    obtenir_scenario(session, scenario_id)
    return list(
        session.scalars(
            select(Annotation).where(Annotation.scenario_id == scenario_id).order_by(Annotation.id)
        )
    )


def obtenir(session: Session, annotation_id: int) -> Annotation:
    annotation = session.get(Annotation, annotation_id)
    if annotation is None:
        raise IntrouvableError(f"Annotation {annotation_id} introuvable")
    return annotation


def creer(session: Session, scenario_id: int, data: AnnotationCreate) -> Annotation:
    scenario = obtenir_scenario(session, scenario_id)
    element = session.get(Element, data.element_id)
    if element is None:
        raise IntrouvableError(f"Élément {data.element_id} introuvable")
    if element.scenario_id != scenario_id and element.terrain_id != scenario.terrain_id:
        raise ValidationMetierError("L'élément n'appartient pas au scénario")
    annotation = Annotation(
        scenario_id=scenario_id, element_id=data.element_id, texte=data.texte
    )
    session.add(annotation)
    session.flush()
    return annotation


def modifier(session: Session, annotation_id: int, data: AnnotationUpdate) -> Annotation:
    annotation = obtenir(session, annotation_id)
    for champ, valeur in data.model_dump(exclude_unset=True).items():
        setattr(annotation, champ, valeur)
    session.flush()
    return annotation


def supprimer(session: Session, annotation_id: int) -> None:
    session.delete(obtenir(session, annotation_id))
    session.flush()
