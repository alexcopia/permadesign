"""Ressources liées par l'ERP aux éléments livrés (spec 10.5) : résumé en
cache (pastilles, fiche Élément), rafraîchi par webservice ; détail demandé à
la demande, jamais stocké ; liens d'ouverture résolus par l'ERP. ERP
injoignable : le cache daté reste affiché, la conception continue."""

from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session

from ..models import Element, RessourceLiee, Scenario, SynchroRessources
from ..ports.ressources_erp import ErpIndisponible, RessourcesErpPort
from .erreurs import IntrouvableError

# Au-delà, le résumé est redemandé à l'ERP à la consultation.
FRAICHEUR = timedelta(minutes=10)


def _utc(d: datetime) -> datetime:
    # SQLite rend des dates naïves (UTC).
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def references_du_scenario(session: Session, scenario: Scenario) -> list[str]:
    return sorted(
        set(
            session.scalars(
                select(Element.reference_externe).where(
                    Element.reference_externe.is_not(None),
                    or_(Element.scenario_id == scenario.id, Element.terrain_id == scenario.terrain_id),
                )
            )
        )
    )


def rafraichir(session: Session, references: list[str], port: RessourcesErpPort) -> None:
    """Remplace le cache de ces références par le résumé de l'ERP (lève
    ErpIndisponible sans toucher au cache)."""
    if not references:
        return
    resume = port.ressources(references)
    instant = datetime.now(timezone.utc)
    session.execute(delete(RessourceLiee).where(RessourceLiee.reference_externe.in_(references)))
    for reference in references:
        for r in resume.get(reference, []):
            session.add(
                RessourceLiee(
                    reference_externe=reference,
                    ressource_id=r["id"],
                    nature=r["nature"],
                    libelle=r["libelle"],
                    application=r["application"],
                    lien=r.get("lien"),
                    etat=r.get("etat"),
                    synchronise_le=instant,
                )
            )
        synchro = session.get(SynchroRessources, reference)
        if synchro is None:
            session.add(SynchroRessources(reference_externe=reference, synchronise_le=instant))
        else:
            synchro.synchronise_le = instant
    session.flush()


def ressources_du_scenario(
    session: Session, scenario: Scenario, port: RessourcesErpPort, forcer: bool = False
) -> dict:
    references = references_du_scenario(session, scenario)
    synchros = {
        s.reference_externe: _utc(s.synchronise_le)
        for s in session.scalars(
            select(SynchroRessources).where(SynchroRessources.reference_externe.in_(references))
        )
    }
    limite = datetime.now(timezone.utc) - FRAICHEUR
    a_rafraichir = [r for r in references if forcer or synchros.get(r) is None or synchros[r] < limite]
    disponible = True
    try:
        rafraichir(session, a_rafraichir, port)
    except ErpIndisponible:
        disponible = False
        session.expire_all()

    par_reference: dict[str, list[RessourceLiee]] = {r: [] for r in references}
    for r in session.scalars(
        select(RessourceLiee)
        .where(RessourceLiee.reference_externe.in_(references))
        .order_by(RessourceLiee.id)
    ):
        par_reference[r.reference_externe].append(r)
    dates = [
        _utc(s.synchronise_le)
        for s in session.scalars(
            select(SynchroRessources).where(SynchroRessources.reference_externe.in_(references))
        )
    ]
    return {
        "disponible": disponible,
        # Synchronisation la plus ancienne : le résumé est au moins aussi frais.
        "synchronise_le": min(dates) if dates else None,
        "par_reference": par_reference,
    }


def detail(
    session: Session, scenario: Scenario, ressource_id: str, port: RessourcesErpPort
) -> dict:
    """Détail à la demande d'une ressource liée à un élément du scénario."""
    ressource = session.scalar(select(RessourceLiee).where(RessourceLiee.ressource_id == ressource_id))
    if ressource is None or ressource.reference_externe not in references_du_scenario(session, scenario):
        raise IntrouvableError(f"Ressource liée {ressource_id} introuvable pour ce scénario")
    return port.detail(ressource.reference_externe, ressource_id)
