"""Évaluation (spec 11) : payload complet du scénario à chaque appel, couple
modèle/version toujours présent au contrat, épinglage de version par scénario,
notation complète persistée et horodatée."""

from pydantic import TypeAdapter
from sqlalchemy.orm import Session

from ..models import Notation, Scenario, Terrain
from ..ports.evaluation import EvaluationServicePort
from ..schemas.geometrie import Geometrie, GeometriePolygone
from . import elements as elements_service
from . import flux as flux_service
from .catalogue import obtenir_type
from .geometrie import aire
from .scenarios import elements_du_scenario, obtenir_scenario
from .terrains_integres import ZONE_TERRAIN

# Configuration du modèle par défaut — pas de sélecteur utilisateur pour ce
# prototype, mais le couple figure déjà dans le contrat (spec 11).
MODELE_DEFAUT = "permacopia-fleur"
VERSION_DEFAUT = "0.1.0"

_adapter = TypeAdapter(Geometrie)

# Natures de zones qui décrivent les lieux, pas la conception.
LIEUX = (elements_service.ZONE_DE_SOL, ZONE_TERRAIN)


def _modele_epingle(scenario: Scenario) -> tuple[str, str]:
    """Un scénario déjà évalué reste épinglé sur sa version (spec 11)."""
    return (
        scenario.modele_evaluation or MODELE_DEFAUT,
        scenario.version_evaluation or VERSION_DEFAUT,
    )


def _epingler(session: Session, scenario: Scenario, modele: str, version: str) -> None:
    if scenario.modele_evaluation is None:
        scenario.modele_evaluation = modele
        scenario.version_evaluation = version
        session.flush()


def _aire_terrain(terrain: Terrain, aire_cellule_m2: float) -> float | None:
    if not terrain.contour or len(terrain.contour) < 3:
        return None
    return round(aire(GeometriePolygone(type="polygone", points=terrain.contour)) * aire_cellule_m2, 2)


def construire_payload(session: Session, scenario: Scenario) -> dict:
    """État complet du scénario (pas de différentiel), flux annualisés (spec 11)."""
    modele, version = _modele_epingle(scenario)
    taille_cellule = scenario.terrain.taille_cellule_m
    aire_cellule_m2 = taille_cellule**2

    elements = elements_du_scenario(session, scenario)
    types = {e.type_catalogue: obtenir_type(session, e.type_catalogue) for e in elements}
    # Zones de sol et terrains intégrés décrivent les lieux : ni élément, ni zonage du design.
    elements = [e for e in elements if types[e.type_catalogue].est_zone not in LIEUX]

    # Regroupements détaillés (spec 8) : un élément qui a des enfants est évalué
    # par l'agrégation de ses enfants ; ses propres estimations (surface,
    # rendement…) sortent des totaux, sinon elles compteraient deux fois. Un
    # ELT encore sans enfant reste évalué sur son estimation sommaire.
    detailles = {e.parent_id for e in elements if e.parent_id is not None}

    elements_payload = []
    # Surface des éléments : somme des surfaces dessinées des éléments (hors
    # zones et regroupements détaillés). Ni la surface du terrain, ni celle des zones.
    aire_gld = aire_wrk = aire_elements = 0.0
    surfaces_zones = []
    nb_guildes = nb_zones = nb_wrk = nb_eau = 0
    rendement_total = 0.0
    for element in elements:
        geometrie = _adapter.validate_python(element.geometrie)
        aire_grille = aire(geometrie) or 0.0
        aire_m2 = aire_grille * aire_cellule_m2
        regroupement = element.id in detailles
        type_cat = types[element.type_catalogue]
        # Zones (permacoles, fonctionnelles) : repères de lecture du terrain
        # (charge de travail, placement), pas des éléments. Leur surface reste
        # un indicateur propre (aire_m2) mais ne s'additionne pas aux éléments
        # qu'elles recouvrent.
        zone = type_cat.est_zone is not None
        elements_payload.append(
            {
                "id": element.id,
                "type_catalogue": element.type_catalogue,
                "categorie_erp": element.categorie_erp,
                "aire_m2": round(aire_m2, 2),
                "attributs": element.attributs or {},
                "zone_permacole_id": element.zone_permacole_id,
                "parent_id": element.parent_id,
                # Évalué par ses enfants : à ne pas additionner.
                "evalue_par_enfants": regroupement,
                "est_zone": zone,
            }
        )
        if zone:
            nb_zones += 1
            surfaces_zones.append(
                {
                    "id": element.id,
                    "nature": type_cat.est_zone,
                    "numero_zone": (element.attributs or {}).get("numero_zone"),
                    "aire_m2": round(aire_m2, 2),
                }
            )
            continue
        if regroupement:
            continue
        aire_elements += aire_m2
        if element.categorie_erp == "GLD":
            aire_gld += aire_m2
        if element.categorie_erp == "WRK":
            aire_wrk += aire_m2
            nb_wrk += 1
        if type_cat.cultivable:
            nb_guildes += 1
        if "eau" in (type_cat.categories_menu or []):
            nb_eau += 1
        rendements = sorted(element.rendement_snapshots, key=lambda s: s.timestamp)
        if rendements:
            rendement_total += rendements[-1].valeur

    flux_payload = []
    temps_travail_total = 0.0
    nb_flux_nourriture = 0
    for f in scenario.flux:
        heures_an = flux_service.annualiser_temps_travail(f)
        temps_travail_total += heures_an
        if f.type_flux_id == "nourriture":
            nb_flux_nourriture += 1
        flux_payload.append(
            {
                "id": f.id,
                "type": f.type_flux_id or f.type_flux_libre,
                "source_id": f.source_id,
                "destination_id": f.destination_id,
                "distance_m": (flux_service.calculer_distance(session, f) or 0) * taille_cellule,
                "temps_travail_h_an": heures_an,
            }
        )

    return {
        "modele": modele,
        "version": version,
        "scenario_id": scenario.id,
        "taille_cellule_m": taille_cellule,
        "elements": elements_payload,
        "flux": flux_payload,
        "synthese": {
            # Trois surfaces distinctes, à ne pas confondre : le terrain (contour
            # de la parcelle, None s'il n'est pas délimité), les éléments
            # aménagés, et chaque zone (repère qui recouvre des éléments).
            "aire_terrain_m2": _aire_terrain(scenario.terrain, aire_cellule_m2),
            "aire_elements_m2": round(aire_elements, 2),
            "surfaces_zones": surfaces_zones,
            "aire_gld_m2": round(aire_gld, 2),
            "aire_wrk_m2": round(aire_wrk, 2),
            "nb_elements_wrk": nb_wrk,
            "nb_guildes": nb_guildes,
            "nb_zones": nb_zones,
            "nb_elements_eau": nb_eau,
            "nb_flux": len(scenario.flux),
            "nb_flux_nourriture": nb_flux_nourriture,
            "temps_travail_h_an": round(temps_travail_total, 1),
            "rendement_kg_an": round(rendement_total, 1),
        },
    }


async def indicateurs(
    session: Session, port: EvaluationServicePort, scenario_id: int, sequence: int
) -> dict:
    scenario = obtenir_scenario(session, scenario_id)
    payload = construire_payload(session, scenario)
    resultat = await port.get_indicateurs(payload)
    _epingler(session, scenario, resultat["modele"], resultat["version"])
    return {"sequence": sequence, **resultat}


async def noter(session: Session, port: EvaluationServicePort, scenario_id: int) -> Notation:
    scenario = obtenir_scenario(session, scenario_id)
    payload = construire_payload(session, scenario)
    resultat = await port.get_notation(payload)
    _epingler(session, scenario, resultat["modele"], resultat["version"])
    notation = Notation(
        scenario_id=scenario_id,
        modele=resultat["modele"],
        version=resultat["version"],
        notes=resultat["notes"],
    )
    session.add(notation)
    session.flush()
    return notation


def lister_notations(session: Session, scenario_id: int) -> list[Notation]:
    obtenir_scenario(session, scenario_id)
    return sorted(
        session.get(Scenario, scenario_id).notations, key=lambda n: n.timestamp, reverse=True
    )
