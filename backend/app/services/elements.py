from sqlalchemy.orm import Session

from ..models import Element
from ..schemas.element import ElementCreate, ElementUpdate
from .catalogue import valider_primitive
from .erreurs import IntrouvableError, ValidationMetierError
from .scenarios import obtenir_scenario


def creer_element(session: Session, scenario_id: int, data: ElementCreate) -> Element:
    obtenir_scenario(session, scenario_id)
    valider_primitive(data.type_catalogue, data.primitive_geometrique, data.geometrie.type)
    element = Element(
        scenario_id=scenario_id,
        type_catalogue=data.type_catalogue,
        primitive_geometrique=data.primitive_geometrique,
        geometrie=data.geometrie.model_dump(),
        nom=data.nom,
    )
    session.add(element)
    session.flush()
    return element


def obtenir_element(session: Session, element_id: int) -> Element:
    element = session.get(Element, element_id)
    if element is None:
        raise IntrouvableError(f"Élément {element_id} introuvable")
    return element


def modifier_element(session: Session, element_id: int, data: ElementUpdate) -> Element:
    element = obtenir_element(session, element_id)
    if data.geometrie is not None:
        if data.geometrie.type != element.primitive_geometrique:
            raise ValidationMetierError(
                f"La nouvelle géométrie '{data.geometrie.type}' ne correspond pas "
                f"à la primitive de l'élément '{element.primitive_geometrique}'"
            )
        element.geometrie = data.geometrie.model_dump()
    if data.nom is not None:
        element.nom = data.nom
    session.flush()
    return element


def supprimer_element(session: Session, element_id: int) -> None:
    session.delete(obtenir_element(session, element_id))
    session.flush()
