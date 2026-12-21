from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Annotation, Element
from ..schemas.annotation import AnnotationCreate, AnnotationRestore, AnnotationUpdate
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
    # Décale chaque nouvelle annotation d'un même élément pour qu'elle ne
    # recouvre pas les précédentes (chacune se déplace ensuite à la main).
    deja = len(
        session.scalars(
            select(Annotation.id).where(
                Annotation.scenario_id == scenario_id, Annotation.element_id == data.element_id
            )
        ).all()
    )
    annotation = Annotation(
        scenario_id=scenario_id,
        element_id=data.element_id,
        texte=data.texte,
        offset_x=2.0 + 1.5 * deja,
        offset_y=-2.0 - 1.5 * deja,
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


def restaurer(session: Session, scenario_id: int, data: AnnotationRestore) -> Annotation:
    """Réinsère une annotation supprimée avec son id d'origine (annulation)."""
    obtenir_scenario(session, scenario_id)
    annotation = Annotation(
        id=data.id,
        scenario_id=scenario_id,
        element_id=data.element_id,
        texte=data.texte,
        offset_x=data.offset_x,
        offset_y=data.offset_y,
        visible=data.visible,
    )
    session.add(annotation)
    session.flush()
    return annotation
