from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_session
from ..dependencies import (
    exiger_auteur_ou_designer_via_commentaire,
    exiger_designer_via_commentaire,
    exiger_lecture_scenario,
    get_current_user,
)
from ..models import User
from ..schemas.commentaire import (
    CommentaireCreate,
    CommentaireOut,
    CommentaireUpdate,
    LectureCommentaires,
)
from ..services import commentaires as service

# Commentaires des lecteurs à l'intention des designers : tout lecteur du
# scénario commente, sans le stylo ; ce n'est pas de la conception.
router = APIRouter(tags=["commentaires"])


@router.get(
    "/scenarios/{scenario_id}/commentaires",
    response_model=list[CommentaireOut],
    dependencies=[Depends(exiger_lecture_scenario)],
)
def lister_commentaires(
    scenario_id: int,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    return service.lister(session, scenario_id, user.id)


@router.post(
    "/scenarios/{scenario_id}/commentaires/lus",
    status_code=204,
    dependencies=[Depends(exiger_lecture_scenario)],
)
def marquer_commentaires_lus(
    scenario_id: int,
    data: LectureCommentaires,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    service.marquer_lus(session, scenario_id, data.ids, user.id)


@router.post(
    "/scenarios/{scenario_id}/commentaires",
    response_model=CommentaireOut,
    status_code=201,
    dependencies=[Depends(exiger_lecture_scenario)],
)
def creer_commentaire(
    scenario_id: int,
    data: CommentaireCreate,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    return service.creer(session, scenario_id, data, auteur_id=user.id)


@router.put(
    "/commentaires/{commentaire_id}",
    response_model=CommentaireOut,
    dependencies=[Depends(exiger_designer_via_commentaire)],
)
def modifier_commentaire(
    commentaire_id: int,
    data: CommentaireUpdate,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    commentaire = service.marquer_traite(session, commentaire_id, data.traite)
    return service.avec_lecture(session, [commentaire], user.id)[0]


@router.delete(
    "/commentaires/{commentaire_id}",
    status_code=204,
    dependencies=[Depends(exiger_auteur_ou_designer_via_commentaire)],
)
def supprimer_commentaire(commentaire_id: int, session: Session = Depends(get_session)):
    service.supprimer(session, commentaire_id)
