from pydantic import TypeAdapter
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Element, GeometrieSnapshot
from ..schemas.element import (
    CaptureTerrainCreate,
    ElementCreate,
    ElementRestore,
    ElementUpdate,
    RegrouperRequest,
)
from ..schemas.geometrie import Geometrie
from . import catalogue as catalogue_service
from . import zones as zones_service
from .erreurs import IntrouvableError, ValidationMetierError
from .geometrie import calculer_ecart, forme_shapely
from .scenarios import obtenir_scenario

_adapter = TypeAdapter(Geometrie)


def _est_zone(session: Session, element: Element) -> bool:
    return catalogue_service.obtenir_type(session, element.type_catalogue).est_zone is not None


def serialiser(element: Element) -> dict:
    """Représentation de sortie, avec dernière capture terrain et dernier rendement."""
    captures = sorted(
        (s for s in element.geometrie_snapshots if s.stade == "verifie_terrain"),
        key=lambda s: s.timestamp,
    )
    rendements = sorted(element.rendement_snapshots, key=lambda s: s.timestamp)
    return {
        "id": element.id,
        "scenario_id": element.scenario_id,
        "terrain_id": element.terrain_id,
        "type_catalogue": element.type_catalogue,
        "categorie_erp": element.categorie_erp,
        "primitive_geometrique": element.primitive_geometrique,
        "geometrie": element.geometrie,
        "attributs": element.attributs or {},
        "nom": element.nom,
        "description": element.description,
        "parent_id": element.parent_id,
        "visible": element.visible,
        "zone_permacole_id": element.zone_permacole_id,
        "zones_fonctionnelles_ids": element.zones_fonctionnelles_ids or [],
        "reference_externe": element.reference_externe,
        "reference_produit": element.reference_produit,
        "references_competences": element.references_competences or [],
        "origine_id": element.origine_id,
        "couleur": element.couleur,
        "texture": element.texture,
        "texture_secondaire": element.texture_secondaire,
        "couleur_secondaire": element.couleur_secondaire,
        "derniere_capture": captures[-1] if captures else None,
        "dernier_rendement": rendements[-1] if rendements else None,
    }


def creer_element(session: Session, scenario_id: int, data: ElementCreate) -> Element:
    obtenir_scenario(session, scenario_id)
    type_catalogue = catalogue_service.obtenir_type(session, data.type_catalogue)
    catalogue_service.valider_primitive(
        type_catalogue, data.primitive_geometrique, data.geometrie.type
    )
    attributs = catalogue_service.valider_attributs(type_catalogue, data.attributs)
    element = Element(
        scenario_id=scenario_id,
        type_catalogue=data.type_catalogue,
        categorie_erp=data.categorie_erp or type_catalogue.categorie_erp_defaut,
        primitive_geometrique=data.primitive_geometrique,
        geometrie=data.geometrie.model_dump(),
        attributs=attributs,
        nom=data.nom,
        description=data.description,
        parent_id=data.parent_id,
    )
    session.add(element)
    session.flush()
    if type_catalogue.est_zone is not None:
        zones_service.verifier_toutes_appartenances(session, scenario_id)
        if type_catalogue.est_zone == "permacole":
            zones_service.detecter_chevauchements(session, scenario_id, element)
    else:
        zones_service.verifier_appartenance(session, element)
    session.flush()
    return element


def restaurer_element(session: Session, scenario_id: int, data: ElementRestore) -> Element:
    """Réinsère un élément supprimé avec son id d'origine (annulation)."""
    obtenir_scenario(session, scenario_id)
    element = Element(
        id=data.id,
        scenario_id=scenario_id,
        type_catalogue=data.type_catalogue,
        categorie_erp=data.categorie_erp,
        primitive_geometrique=data.primitive_geometrique,
        geometrie=data.geometrie.model_dump(),
        attributs=data.attributs,
        nom=data.nom,
        description=data.description,
        parent_id=data.parent_id,
        visible=data.visible,
        zone_permacole_id=data.zone_permacole_id,
        zones_fonctionnelles_ids=data.zones_fonctionnelles_ids,
        reference_externe=data.reference_externe,
        reference_produit=data.reference_produit,
        references_competences=data.references_competences,
    )
    session.add(element)
    session.flush()
    return element


def obtenir_element(session: Session, element_id: int) -> Element:
    element = session.get(Element, element_id)
    if element is None:
        raise IntrouvableError(f"Élément {element_id} introuvable")
    return element


def modifier_element(session: Session, element_id: int, data: ElementUpdate) -> Element:
    element = obtenir_element(session, element_id)
    type_catalogue = catalogue_service.obtenir_type(session, element.type_catalogue)
    champs = data.model_dump(exclude_unset=True)

    if "geometrie" in champs and data.geometrie is not None:
        if data.geometrie.type != element.primitive_geometrique:
            raise ValidationMetierError(
                f"La nouvelle géométrie '{data.geometrie.type}' ne correspond pas "
                f"à la primitive de l'élément '{element.primitive_geometrique}'"
            )
        element.geometrie = data.geometrie.model_dump()
    if "attributs" in champs and data.attributs is not None:
        element.attributs = catalogue_service.valider_attributs(type_catalogue, data.attributs)
    for champ in (
        "nom",
        "description",
        "categorie_erp",
        "visible",
        "parent_id",
        "zone_permacole_id",
        "reference_produit",
        "references_competences",
        "couleur",
        "texture",
        "texture_secondaire",
        "couleur_secondaire",
    ):
        if champ in champs:
            # "" équivaut à None (retrait de la couleur/texture).
            valeur = champs[champ]
            if champ in ("couleur", "texture", "texture_secondaire", "couleur_secondaire"):
                valeur = valeur or None
            setattr(element, champ, valeur)

    session.flush()
    if "geometrie" in champs and element.scenario_id is not None:
        if type_catalogue.est_zone is not None:
            zones_service.verifier_toutes_appartenances(session, element.scenario_id)
            if type_catalogue.est_zone == "permacole":
                zones_service.detecter_chevauchements(session, element.scenario_id, element)
        else:
            zones_service.verifier_appartenance(session, element)
    session.flush()
    return element


def supprimer_element(session: Session, element_id: int) -> None:
    element = obtenir_element(session, element_id)
    # Rattache les enfants au grand-parent plutôt que de les supprimer.
    for enfant in session.scalars(select(Element).where(Element.parent_id == element_id)):
        enfant.parent_id = element.parent_id
    session.delete(element)
    session.flush()


def regrouper(session: Session, scenario_id: int, data: RegrouperRequest) -> Element:
    """Regroupe des éléments en nœud ELT : parent avec géométrie enveloppe (spec 8)."""
    obtenir_scenario(session, scenario_id)
    enfants = [obtenir_element(session, eid) for eid in data.element_ids]
    for enfant in enfants:
        if enfant.scenario_id != scenario_id:
            raise ValidationMetierError(
                f"L'élément {enfant.id} n'appartient pas au scénario {scenario_id}"
            )
        if _est_zone(session, enfant):
            raise ValidationMetierError("Une zone ne peut pas être regroupée dans un ELT")

    from shapely.ops import unary_union

    enveloppe = unary_union(
        [forme_shapely(_adapter.validate_python(e.geometrie)) for e in enfants]
    ).convex_hull.buffer(0.5, quad_segs=2)
    points = [[round(x, 3), round(y, 3)] for x, y in enveloppe.exterior.coords[:-1]]

    groupe = Element(
        scenario_id=scenario_id,
        type_catalogue="groupe",
        categorie_erp="ELT",
        primitive_geometrique="polygone",
        geometrie={"type": "polygone", "points": points, "rayon_angles": 0.5},
        nom=data.nom or "Groupe",
    )
    session.add(groupe)
    session.flush()
    for enfant in enfants:
        enfant.parent_id = groupe.id
    zones_service.verifier_appartenance(session, groupe)
    session.flush()
    return groupe


def ajouter_capture_terrain(
    session: Session, element_id: int, data: CaptureTerrainCreate
) -> GeometrieSnapshot:
    """Capture terrain (mock PermaGuild) : snapshot vérifié terrain conservé,
    l'esquisse n'est jamais écrasée (spec 6.2, 6.3)."""
    element = obtenir_element(session, element_id)
    if data.geometrie.type != element.primitive_geometrique:
        raise ValidationMetierError(
            f"La capture '{data.geometrie.type}' ne correspond pas à la primitive "
            f"de l'élément '{element.primitive_geometrique}'"
        )
    snapshot = GeometrieSnapshot(
        element_id=element.id,
        stade="verifie_terrain",
        geometrie=data.geometrie.model_dump(),
        source=data.source,
    )
    session.add(snapshot)
    session.flush()

    # Divergence de zone éventuelle, détectée sur la géométrie capturée (spec 6.1).
    if element.scenario_id is not None:
        geometrie_avant = element.geometrie
        element.geometrie = data.geometrie.model_dump()
        zones_service.verifier_appartenance(session, element)
        element.geometrie = geometrie_avant
    session.flush()
    return snapshot


def calculer_ecart_element(session: Session, element_id: int) -> dict:
    element = obtenir_element(session, element_id)
    captures = sorted(
        (s for s in element.geometrie_snapshots if s.stade == "verifie_terrain"),
        key=lambda s: s.timestamp,
    )
    if not captures:
        raise ValidationMetierError("Aucune capture terrain pour cet élément")
    esquisse = _adapter.validate_python(element.geometrie)
    capture = _adapter.validate_python(captures[-1].geometrie)
    ecart = calculer_ecart(esquisse, capture)
    terrain = element.scenario.terrain if element.scenario else element.terrain
    if ecart.get("deplacement") is not None and terrain is not None:
        ecart["deplacement_m"] = ecart["deplacement"] * terrain.taille_cellule_m
    return ecart
