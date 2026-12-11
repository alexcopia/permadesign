"""Points de contrôle JSON canoniques versionnés en git, et export ERP par
comparaison au dernier snapshot committé (spec 10.1, 10.3).

Le dépôt git des snapshots est local à l'application (usage technique interne,
pas une revue grand public).
"""

import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy.orm import Session

from ..models import Element, Scenario
from ..ports.export_erp import ExportErpPort
from . import elements as elements_service
from . import flux as flux_service
from .erreurs import ValidationMetierError
from .scenarios import obtenir_scenario

SNAPSHOTS_DIR = Path(__file__).resolve().parent.parent.parent / "snapshots"


def _git(*args: str) -> str:
    resultat = subprocess.run(
        ["git", "-C", str(SNAPSHOTS_DIR), *args], capture_output=True, text=True, check=True
    )
    return resultat.stdout.strip()


def _rien_a_committer() -> bool:
    """Vrai si l'index ne contient aucune modification à committer (état
    identique au dernier point de contrôle)."""
    resultat = subprocess.run(
        ["git", "-C", str(SNAPSHOTS_DIR), "diff", "--cached", "--quiet"],
        capture_output=True,
        text=True,
    )
    return resultat.returncode == 0


def initialiser_depot() -> None:
    SNAPSHOTS_DIR.mkdir(exist_ok=True)
    if not (SNAPSHOTS_DIR / ".git").exists():
        _git("init", "-q")
        _git("config", "user.name", "PermaDesign")
        _git("config", "user.email", "permadesign@localhost")


def _etat_canonique(session: Session, scenario: Scenario) -> dict:
    """Sérialisation déterministe et diff-friendly du scénario (spec 10.1)."""
    elements = [
        {
            "id": e.id,
            "type_catalogue": e.type_catalogue,
            "categorie_erp": e.categorie_erp,
            "primitive_geometrique": e.primitive_geometrique,
            "geometrie": e.geometrie,
            "attributs": e.attributs or {},
            "nom": e.nom,
            "description": e.description,
            "parent_id": e.parent_id,
            "zone_permacole_id": e.zone_permacole_id,
            "reference_externe": e.reference_externe,
        }
        for e in sorted(scenario.elements, key=lambda e: e.id)
    ]
    fluxs = [
        {
            "id": f.id,
            "type_flux_id": f.type_flux_id,
            "type_flux_libre": f.type_flux_libre,
            "source_id": f.source_id,
            "destination_id": f.destination_id,
            "chemin_id": f.chemin_id,
            "quantite_valeur": f.quantite_valeur,
            "quantite_unite": f.quantite_unite,
            "frequence_valeur": f.frequence_valeur,
            "frequence_periode": f.frequence_periode,
            "temps_travail_valeur": f.temps_travail_valeur,
            "temps_travail_periode": f.temps_travail_periode,
        }
        for f in sorted(scenario.flux, key=lambda f: f.id)
    ]
    return {
        "scenario": {"id": scenario.id, "nom": scenario.nom, "terrain_id": scenario.terrain_id},
        "elements": elements,
        "flux": fluxs,
    }


def _chemin_fichier(scenario_id: int) -> Path:
    return SNAPSHOTS_DIR / f"scenario-{scenario_id}.json"


def charger_dernier_snapshot(scenario_id: int) -> dict | None:
    fichier = _chemin_fichier(scenario_id)
    if not fichier.exists():
        return None
    # Référence de comparaison = dernier état committé, pas le fichier de travail.
    try:
        contenu = _git("show", f"HEAD:{fichier.name}")
        return json.loads(contenu)
    except (subprocess.CalledProcessError, json.JSONDecodeError):
        return None


def creer_point_de_controle(session: Session, scenario_id: int, message: str | None = None) -> dict:
    initialiser_depot()
    scenario = obtenir_scenario(session, scenario_id)
    etat = _etat_canonique(session, scenario)
    fichier = _chemin_fichier(scenario_id)
    fichier.write_text(
        json.dumps(etat, sort_keys=True, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
    )
    _git("add", fichier.name)
    if _rien_a_committer():
        # État identique au dernier point de contrôle : aucun nouveau commit
        # (on renvoie `cree=False` pour que l'UI ne prétende pas le contraire).
        commit = _git("rev-parse", "--short", "HEAD")
        return {
            "fichier": fichier.name,
            "commit": commit,
            "cree": False,
            "message": "État inchangé depuis le dernier point de contrôle — aucun nouveau point créé.",
        }
    horodatage = datetime.now(timezone.utc).isoformat(timespec="seconds")
    libelle = message or f"Point de contrôle scénario {scenario_id} — {horodatage}"
    _git("commit", "-q", "-m", libelle)
    commit = _git("rev-parse", "--short", "HEAD")
    return {"fichier": fichier.name, "commit": commit, "cree": True, "message": libelle}


def exporter_vers_erp(session: Session, scenario_id: int, port: ExportErpPort) -> dict:
    """Compare l'état courant au dernier snapshot committé : créations, mises à
    jour, archivages (suppression propagée comme archivage) — spec 10.3.
    Réservé au scénario de référence du terrain : les variantes partagent les
    références ERP de leurs éléments et écraseraient ses objets."""
    initialiser_depot()
    scenario = obtenir_scenario(session, scenario_id)
    if not scenario.est_reference:
        raise ValidationMetierError(
            "Seul le scénario de référence du terrain est exportable vers l'ERP : "
            "désignez ce scénario comme référence pour l'exporter"
        )
    dernier = charger_dernier_snapshot(scenario_id)
    anciens = {e["id"]: e for e in (dernier or {}).get("elements", [])}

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
        if any(
            ancien.get(champ) != actuel.get(champ)
            for champ in ("geometrie", "attributs", "nom", "categorie_erp", "zone_permacole_id")
        ):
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

    point = creer_point_de_controle(
        session, scenario_id, message=f"Export ERP scénario {scenario_id}"
    )
    return {
        "creations": creations,
        "mises_a_jour": mises_a_jour,
        "archivages": archivages,
        "references_attribuees": {str(k): v for k, v in references.items()},
        "point_de_controle": point,
    }
