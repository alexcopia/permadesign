"""Intégrations externes : jetons d'application (ex. PermaGuild) et
application des mises à jour externes.

Politique : une mise à jour venant d'une source externe s'applique
directement, même si un designer détient le verrou d'édition. Elle est
signalée sur le scénario (maj_externe_le / maj_externe_resume), que les
clients connectés détectent via l'état du verrou (rafraîchissement +
réinitialisation de leur historique d'annulation).
"""

import hashlib
import secrets
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import JetonIntegration, Scenario
from ..schemas.imports import ImportRequest, ImportResultat
from . import import_elements
from .erreurs import IntrouvableError, ValidationMetierError

PREFIXE_JETON = "pdi_"


def _empreinte(jeton: str) -> str:
    return hashlib.sha256(jeton.encode()).hexdigest()


def creer_jeton(session: Session, scenario: Scenario, nom: str, user_id: int | None) -> tuple[JetonIntegration, str]:
    """Crée un jeton ; renvoie (enregistrement, jeton en clair — à montrer une seule fois)."""
    jeton = PREFIXE_JETON + secrets.token_urlsafe(32)
    enregistrement = JetonIntegration(
        scenario_id=scenario.id,
        nom=nom,
        empreinte=_empreinte(jeton),
        prefixe=jeton[:10],
        cree_par_id=user_id,
    )
    session.add(enregistrement)
    session.flush()
    return enregistrement, jeton


def lister_jetons(session: Session, scenario_id: int) -> list[JetonIntegration]:
    return list(
        session.scalars(
            select(JetonIntegration)
            .where(JetonIntegration.scenario_id == scenario_id)
            .order_by(JetonIntegration.id)
        )
    )


def revoquer_jeton(session: Session, scenario_id: int, jeton_id: int) -> None:
    jeton = session.get(JetonIntegration, jeton_id)
    if jeton is None or jeton.scenario_id != scenario_id:
        raise IntrouvableError(f"Jeton d'intégration {jeton_id} introuvable")
    session.delete(jeton)
    session.flush()


def authentifier(session: Session, jeton: str) -> JetonIntegration | None:
    if not jeton.startswith(PREFIXE_JETON):
        return None
    enregistrement = session.scalars(
        select(JetonIntegration).where(JetonIntegration.empreinte == _empreinte(jeton))
    ).first()
    if enregistrement is not None:
        enregistrement.dernier_usage_le = datetime.now(timezone.utc)
    return enregistrement


def resumer(source: str, resultat: ImportResultat) -> str | None:
    """Résumé lisible d'une synchronisation, ou None si rien n'a changé."""
    parties = []
    if resultat.crees:
        parties.append(f"{len(resultat.crees)} créé(s)")
    if resultat.mis_a_jour:
        parties.append(f"{len(resultat.mis_a_jour)} mis à jour")
    if not parties:
        return None
    nom = "PermaGuild" if source == "permaguild" else source
    return f"{nom} : {', '.join(parties)}"


def appliquer_maj_externe(session: Session, scenario_id: int, requete: ImportRequest) -> ImportResultat:
    """Synchronisation externe : import idempotent (source obligatoire) appliqué
    sans verrou, puis signalée sur le scénario si quelque chose a changé."""
    source = (requete.source or "").strip()
    if not source:
        raise ValidationMetierError(
            "Une synchronisation externe doit préciser sa source (import idempotent)"
        )
    resultat = import_elements.importer(session, scenario_id, requete)
    resume = resumer(source, resultat)
    if resume:
        scenario = session.get(Scenario, scenario_id)
        scenario.maj_externe_le = datetime.now(timezone.utc)
        scenario.maj_externe_resume = resume
        session.flush()
    return resultat
