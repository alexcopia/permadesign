"""Livraison de versions à l'ERP (spec 10.3) : livrer = publier une version,
qui devient un livrable immuable côté ERP. Pas de calcul de différences :
l'ERP compare les livrables si son processus l'exige. L'étape est fournie par
l'ERP (maître du processus) et n'est jamais interprétée ici."""

from sqlalchemy.orm import Session

from ..models import Element, LivraisonVersion, VersionScenario
from ..ports.livraison_erp import LivraisonErpPort
from . import versions as versions_service
from .erreurs import ValidationMetierError
from .scenarios import obtenir_scenario


def etapes(session: Session, scenario_id: int, port: LivraisonErpPort) -> list[dict]:
    terrain = obtenir_scenario(session, scenario_id).terrain
    return port.etapes({"id": terrain.id, "code": terrain.code, "nom": terrain.nom})


def _livrable(version: VersionScenario, etape_id: str) -> dict:
    scenario = version.scenario
    terrain = scenario.terrain
    return {
        "etape_id": etape_id,
        "terrain": {"id": terrain.id, "code": terrain.code, "nom": terrain.nom},
        "scenario": {"id": scenario.id, "nom": scenario.nom},
        "version": {
            "id": version.id,
            "version": version.version,
            "nom": version.nom,
            "description": version.description,
            "cree_le": version.cree_le.isoformat(),
            "auteur": version.auteur.nom if version.auteur else None,
        },
        # Modèle complet de la version (éléments avec leur identité, flux, zones ;
        # éléments préexistants du terrain en contexte).
        "modele": version.contenu,
    }


def livrer(
    session: Session,
    scenario_id: int,
    port: LivraisonErpPort,
    etape_id: str,
    version_id: int | None = None,
    auteur_id: int | None = None,
) -> dict:
    scenario = obtenir_scenario(session, scenario_id)
    if etape_id not in {e["id"] for e in etapes(session, scenario_id, port)}:
        raise ValidationMetierError(f"Étape « {etape_id} » inconnue de l'ERP pour ce projet")
    version_creee = False
    if version_id is not None:
        version = versions_service.obtenir_version(session, scenario_id, version_id)
    else:
        version = versions_service.version_courante(session, scenario)
        if version is None:
            version = versions_service.creer_version(
                session, scenario, nom="Livraison", origine="livraison", auteur_id=auteur_id
            )
            version_creee = True

    resultat = port.livrer(_livrable(version, etape_id))

    # Références attribuées aux éléments livrés pour la première fois : identité
    # dans l'ERP (hors conception, la version n'en est pas modifiée).
    references = {}
    for element_id, reference in resultat["references"].items():
        element = session.get(Element, int(element_id))
        if element is not None and element.scenario_id == scenario.id and not element.reference_externe:
            element.reference_externe = reference
            references[str(element_id)] = reference
    livraison = LivraisonVersion(
        version_id=version.id,
        livrable_id=resultat["livrable_id"],
        etape_id=resultat["etape_id"],
        etape_libelle=resultat["etape_libelle"],
        indice=resultat.get("indice"),
        auteur_id=auteur_id,
    )
    session.add(livraison)
    session.flush()
    session.refresh(version, ["livraisons"])
    return {
        "livraison": livraison,
        "version": version,
        "version_creee": version_creee,
        "references_attribuees": references,
    }
