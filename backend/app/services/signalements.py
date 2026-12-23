from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Signalement
from ..schemas.signalement import SignalementOut
from .erreurs import IntrouvableError
from . import zones as zones_service
from .elements import obtenir_element


def lister(session: Session, scenario_id: int) -> list[Signalement]:
    return list(
        session.scalars(
            select(Signalement)
            .where(Signalement.scenario_id == scenario_id)
            .order_by(Signalement.timestamp.desc())
        )
    )


def decrire(session: Session, signalement: Signalement) -> SignalementOut:
    """Avec les solutions qui conviennent encore."""
    sortie = SignalementOut.model_validate(signalement)
    if signalement.type == "chevauchement_zones" and signalement.statut == "en_attente":
        if conflit := zones_service.conflit(session, signalement):
            sortie.solutions = conflit.solutions
            sortie.zone_englobante_id = conflit.englobante.id if conflit.englobante else None
    return sortie


def resoudre(session: Session, signalement_id: int, action: str, solution: str | None = None) -> Signalement:
    """Aucun signalement ne bloque ; la proposition reste disponible tant qu'elle
    n'est pas traitée (spec 12.6)."""
    signalement = session.get(Signalement, signalement_id)
    if signalement is None:
        raise IntrouvableError(f"Signalement {signalement_id} introuvable")
    if signalement.statut != "en_attente":
        return signalement

    if action == "ignorer":
        signalement.statut = "ignore"
        session.flush()
        return signalement

    if signalement.type == "divergence_zone" and signalement.element_id is not None:
        element = obtenir_element(session, signalement.element_id)
        element.zone_permacole_id = signalement.proposition.get("zone_permacole_id")
        element.zones_fonctionnelles_ids = signalement.proposition.get(
            "zones_fonctionnelles_ids", []
        )
    elif signalement.type == "chevauchement_zones":
        zones_service.resoudre_chevauchement(session, signalement, solution)

    signalement.statut = "resolu"
    session.flush()
    return signalement
