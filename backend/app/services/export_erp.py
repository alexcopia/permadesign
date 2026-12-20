"""Export vers l'ERP par comparaison à la **dernière version exportée** du
scénario (spec 10.3) : créations, mises à jour, archivages. Chaque export est
enregistré comme une version du scénario (origine `export_erp`), qui devient
la base du prochain export — les versions prises entre deux exports ne la
déplacent pas."""

from sqlalchemy.orm import Session

from ..models import Element
from ..ports.export_erp import ExportErpPort
from . import elements as elements_service
from . import versions as versions_service
from .erreurs import ValidationMetierError
from .scenarios import obtenir_scenario

# Champs dont la modification vaut mise à jour de l'objet ERP.
CHAMPS_ERP = ("geometrie", "attributs", "nom", "categorie_erp", "zone_permacole_id")


def exporter_vers_erp(
    session: Session, scenario_id: int, port: ExportErpPort, auteur_id: int | None = None
) -> dict:
    """Réservé au scénario de référence du terrain : les variantes partagent les
    références ERP de leurs éléments et écraseraient ses objets."""
    scenario = obtenir_scenario(session, scenario_id)
    if not scenario.est_reference:
        raise ValidationMetierError(
            "Seul le scénario de référence du terrain est exportable vers l'ERP : "
            "désignez ce scénario comme référence pour l'exporter"
        )
    base = scenario.version_export_erp
    anciens = {e["id"]: e for e in (base.contenu.get("elements", []) if base else [])}

    courants: dict[int, Element] = {e.id: e for e in scenario.elements}
    # Un élément déjà lié à un objet ERP (guilde implantée importée de
    # PermaGuild, variante devenue référence) n'est jamais une création : son
    # objet existe, il est mis à jour.
    creations = [
        eid for eid, e in courants.items() if eid not in anciens and not e.reference_externe
    ]
    mises_a_jour = [
        eid for eid, e in courants.items() if eid not in anciens and e.reference_externe
    ]
    for eid, element in courants.items():
        ancien = anciens.get(eid)
        if ancien is None:
            continue
        actuel = elements_service.serialiser(element)
        if any(ancien.get(champ) != actuel.get(champ) for champ in CHAMPS_ERP):
            mises_a_jour.append(eid)
    archivages = [
        ancien["reference_externe"]
        for eid, ancien in anciens.items()
        if eid not in courants and ancien.get("reference_externe")
    ]

    references = port.exporter(
        creations=[elements_service.serialiser(courants[eid]) for eid in creations],
        mises_a_jour=[elements_service.serialiser(courants[eid]) for eid in mises_a_jour],
        archivages=archivages,
    )
    for element_id, reference in references.items():
        element = courants.get(int(element_id))
        if element is not None:
            element.reference_externe = reference
    session.flush()

    # L'état exporté (références attribuées comprises) devient une version,
    # sauf s'il n'a pas bougé depuis le dernier export.
    inchange = base is not None and versions_service.etat_identique(session, scenario, base)
    if not inchange:
        base = versions_service.creer_version(
            session, scenario, nom="Export ERP", origine="export_erp", auteur_id=auteur_id
        )
        scenario.version_export_erp_id = base.id
        session.flush()
    return {
        "creations": creations,
        "mises_a_jour": mises_a_jour,
        "archivages": archivages,
        "references_attribuees": {str(k): v for k, v in references.items()},
        "version": base,
        "version_creee": not inchange,
    }
