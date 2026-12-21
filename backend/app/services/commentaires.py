"""Commentaires des lecteurs à l'intention des designers (hors conception)."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Commentaire, Element, LectureCommentaire
from ..schemas.commentaire import CommentaireCreate
from .erreurs import IntrouvableError, ValidationMetierError
from .scenarios import obtenir_scenario


def avec_lecture(session: Session, commentaires: list[Commentaire], user_id: int) -> list[Commentaire]:
    """Renseigne `lu` (attribut d'affichage) pour l'utilisateur donné."""
    ids = [c.id for c in commentaires]
    lus = set(
        session.scalars(
            select(LectureCommentaire.commentaire_id).where(
                LectureCommentaire.user_id == user_id, LectureCommentaire.commentaire_id.in_(ids)
            )
        )
    ) if ids else set()
    for c in commentaires:
        c.lu = c.auteur_id == user_id or c.id in lus
    return commentaires


def lister(session: Session, scenario_id: int, user_id: int) -> list[Commentaire]:
    obtenir_scenario(session, scenario_id)
    commentaires = list(
        session.scalars(
            select(Commentaire).where(Commentaire.scenario_id == scenario_id).order_by(Commentaire.id)
        )
    )
    return avec_lecture(session, commentaires, user_id)


def marquer_lus(session: Session, scenario_id: int, ids: list[int], user_id: int) -> None:
    """Marque lus (pour cet utilisateur) les commentaires donnés du scénario."""
    a_marquer = set(
        session.scalars(
            select(Commentaire.id).where(Commentaire.scenario_id == scenario_id, Commentaire.id.in_(ids))
        )
    ) if ids else set()
    deja = set(
        session.scalars(
            select(LectureCommentaire.commentaire_id).where(
                LectureCommentaire.user_id == user_id, LectureCommentaire.commentaire_id.in_(a_marquer)
            )
        )
    ) if a_marquer else set()
    for cid in sorted(a_marquer - deja):
        session.add(LectureCommentaire(commentaire_id=cid, user_id=user_id))
    session.flush()


def obtenir(session: Session, commentaire_id: int) -> Commentaire:
    commentaire = session.get(Commentaire, commentaire_id)
    if commentaire is None:
        raise IntrouvableError(f"Commentaire {commentaire_id} introuvable")
    return commentaire


def creer(
    session: Session, scenario_id: int, data: CommentaireCreate, auteur_id: int
) -> Commentaire:
    scenario = obtenir_scenario(session, scenario_id)
    texte = data.texte.strip()
    if not texte:
        raise ValidationMetierError("Commentaire vide")
    element_id = data.element_id
    parent_id = None
    if data.parent_id is not None:
        parent = session.get(Commentaire, data.parent_id)
        if parent is None or parent.scenario_id != scenario_id:
            raise IntrouvableError(f"Commentaire {data.parent_id} introuvable")
        # Un seul niveau : répondre à une réponse prolonge le même fil.
        parent_id = parent.parent_id or parent.id
        element_id = parent.element_id
    elif data.element_id is not None:
        element = session.get(Element, data.element_id)
        if element is None:
            raise IntrouvableError(f"Élément {data.element_id} introuvable")
        if element.scenario_id != scenario_id and element.terrain_id != scenario.terrain_id:
            raise ValidationMetierError("L'élément n'appartient pas au scénario")
    commentaire = Commentaire(
        scenario_id=scenario_id,
        element_id=element_id,
        parent_id=parent_id,
        texte=texte,
        auteur_id=auteur_id,
    )
    session.add(commentaire)
    session.flush()
    commentaire.lu = True
    return commentaire


def marquer_traite(session: Session, commentaire_id: int, traite: bool) -> Commentaire:
    commentaire = obtenir(session, commentaire_id)
    commentaire.traite = traite
    session.flush()
    return commentaire


def supprimer(session: Session, commentaire_id: int) -> None:
    session.delete(obtenir(session, commentaire_id))
    session.flush()
