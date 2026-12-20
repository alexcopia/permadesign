from pydantic import TypeAdapter
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Element, Flux, TypeFlux
from ..schemas.flux import FluxCreate, FluxRestore, FluxUpdate
from ..schemas.geometrie import Geometrie
from .erreurs import IntrouvableError, ValidationMetierError
from .geometrie import distance_vol_oiseau, longueur
from .scenarios import obtenir_scenario

_adapter = TypeAdapter(Geometrie)

# Facteurs d'annualisation des périodes hétérogènes (spec 7.2, 11).
FACTEURS_ANNUELS = {"jour": 365.0, "semaine": 52.0, "mois": 12.0, "saison": 4.0, "an": 1.0}


def calculer_distance(session: Session, flux: Flux, trouver=None) -> float | None:
    """Longueur du chemin rattaché si renseigné, sinon vol d'oiseau entre les
    points de référence des deux extrémités (spec 7.1). `trouver(id)` : source
    des éléments (par défaut la base ; une version de scénario fournit les
    siens)."""
    trouver = trouver or (lambda element_id: session.get(Element, element_id))
    if flux.chemin_id is not None:
        chemin = trouver(flux.chemin_id)
        if chemin is not None:
            return longueur(_adapter.validate_python(chemin.geometrie))
    source = trouver(flux.source_id)
    destination = trouver(flux.destination_id)
    if source is None or destination is None:
        return None
    return distance_vol_oiseau(
        _adapter.validate_python(source.geometrie),
        _adapter.validate_python(destination.geometrie),
    )


def serialiser(session: Session, flux: Flux, taille_cellule_m: float, trouver=None) -> dict:
    distance = calculer_distance(session, flux, trouver)
    return {
        "id": flux.id,
        "scenario_id": flux.scenario_id,
        "type_flux_id": flux.type_flux_id,
        "type_flux_libre": flux.type_flux_libre,
        "source_id": flux.source_id,
        "destination_id": flux.destination_id,
        "chemin_id": flux.chemin_id,
        "quantite_valeur": flux.quantite_valeur,
        "quantite_unite": flux.quantite_unite,
        "frequence_valeur": flux.frequence_valeur,
        "frequence_periode": flux.frequence_periode,
        "temps_travail_valeur": flux.temps_travail_valeur,
        "temps_travail_periode": flux.temps_travail_periode,
        "visible": flux.visible,
        "distance": distance,
        "distance_m": distance * taille_cellule_m if distance is not None else None,
    }


def _valider_extremites(session: Session, scenario_id: int, source_id: int, destination_id: int):
    for element_id in (source_id, destination_id):
        element = session.get(Element, element_id)
        if element is None:
            raise IntrouvableError(f"Élément {element_id} introuvable")
        scenario = obtenir_scenario(session, scenario_id)
        if element.scenario_id != scenario_id and element.terrain_id != scenario.terrain_id:
            raise ValidationMetierError(
                f"L'élément {element_id} n'appartient ni au scénario ni à son terrain"
            )
    if source_id == destination_id:
        raise ValidationMetierError("Un flux relie deux éléments distincts")


def _valider_chemin(session: Session, chemin_id: int | None):
    if chemin_id is None:
        return
    chemin = session.get(Element, chemin_id)
    if chemin is None or chemin.primitive_geometrique != "ligne":
        raise ValidationMetierError("chemin_id doit référencer un élément de primitive ligne")


def _valider_type(session: Session, type_flux_id: str | None):
    if type_flux_id is not None and session.get(TypeFlux, type_flux_id) is None:
        raise IntrouvableError(f"Type de flux '{type_flux_id}' introuvable")


def creer_flux(session: Session, scenario_id: int, data: FluxCreate) -> Flux:
    _valider_extremites(session, scenario_id, data.source_id, data.destination_id)
    _valider_chemin(session, data.chemin_id)
    _valider_type(session, data.type_flux_id)
    flux = Flux(scenario_id=scenario_id, **data.model_dump())
    session.add(flux)
    session.flush()
    return flux


def restaurer_flux(session: Session, scenario_id: int, data: FluxRestore) -> Flux:
    """Réinsère un flux supprimé avec son id d'origine (annulation)."""
    obtenir_scenario(session, scenario_id)
    flux = Flux(id=data.id, scenario_id=scenario_id, **data.model_dump(exclude={"id"}))
    session.add(flux)
    session.flush()
    return flux


def obtenir_flux(session: Session, flux_id: int) -> Flux:
    flux = session.get(Flux, flux_id)
    if flux is None:
        raise IntrouvableError(f"Flux {flux_id} introuvable")
    return flux


def modifier_flux(session: Session, flux_id: int, data: FluxUpdate) -> Flux:
    flux = obtenir_flux(session, flux_id)
    champs = data.model_dump(exclude_unset=True)
    if "chemin_id" in champs:
        _valider_chemin(session, champs["chemin_id"])
    if "type_flux_id" in champs:
        _valider_type(session, champs["type_flux_id"])
    for champ, valeur in champs.items():
        setattr(flux, champ, valeur)
    if not flux.type_flux_id and not flux.type_flux_libre:
        raise ValidationMetierError("type_flux_id ou type_flux_libre doit rester renseigné")
    session.flush()
    return flux


def supprimer_flux(session: Session, flux_id: int) -> None:
    session.delete(obtenir_flux(session, flux_id))
    session.flush()


def lister_types_flux(session: Session) -> list[TypeFlux]:
    return list(session.scalars(select(TypeFlux).order_by(TypeFlux.slug)))


def annualiser_temps_travail(flux: Flux) -> float:
    """Heures de travail par an, normalisées sur une base commune (spec 11)."""
    if flux.temps_travail_valeur is None:
        return 0.0
    facteur = FACTEURS_ANNUELS.get(flux.temps_travail_periode or "an", 1.0)
    return flux.temps_travail_valeur * facteur
