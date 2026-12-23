from datetime import timedelta

from pydantic import TypeAdapter
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..models import (
    Element,
    ElementSupprime,
    GeometrieSnapshot,
    RendementSnapshot,
    Terrain,
    TypeCatalogue,
    maintenant,
)
from ..schemas.element import (
    CaptureTerrainCreate,
    ElementCreate,
    ElementUpdate,
    RegrouperRequest,
)
from ..schemas.geometrie import Geometrie
from . import baissieres
from . import catalogue as catalogue_service
from . import zones as zones_service
from .erreurs import IntrouvableError, ValidationMetierError
from .geometrie import calculer_ecart, forme_shapely
from .terrains_integres import TERRAIN_INTEGRE, ZONE_TERRAIN, actualiser, reference
from .instantanes import depuis_ligne, en_ligne
from .scenarios import obtenir_scenario

_adapter = TypeAdapter(Geometrie)

# Nature (`est_zone`) des zones qui décrivent le sol du terrain.
ZONE_DE_SOL = "sol"
# Zones d'où une partie peut être retirée : permacoles, et ombres portées calculées.
AVEC_TROUS = ("zone_permacole", "ombre_portee")

# Durée de conservation des éléments supprimés, bien au-delà d'une session
# d'édition (l'historique d'annulation est vidé en quittant le scénario).
CONSERVATION_SUPPRIMES = timedelta(days=30)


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
        "source_externe": element.source_externe,
        "id_source_externe": element.id_source_externe,
        "coords_gps_source": element.coords_gps_source,
        "modele_terrain": (
            {
                "deblai_m3": element.modele_terrain.deblai_m3,
                "remblai_m3": element.modele_terrain.remblai_m3,
                "cote_cible_m": element.modele_terrain.cote_cible_m,
            }
            if element.modele_terrain is not None
            else None
        ),
        "couleur": element.couleur,
        "texture": element.texture,
        "texture_secondaire": element.texture_secondaire,
        "couleur_secondaire": element.couleur_secondaire,
        "derniere_capture": captures[-1] if captures else None,
        "dernier_rendement": rendements[-1] if rendements else None,
    }


def _categorie_erp(type_catalogue: TypeCatalogue, demandee: str | None) -> str:
    """Catégorie demandée, sinon le défaut du type. Une zone est un repère, pas
    un élément : toujours celle de son type (GNR), non modifiable (spec 4)."""
    if type_catalogue.est_zone is not None:
        return type_catalogue.categorie_erp_defaut
    return demandee or type_catalogue.categorie_erp_defaut


def _geometrie(type_catalogue: TypeCatalogue, geometrie: Geometrie) -> dict:
    """Géométrie à enregistrer. Un trou qui n'est plus dans sa zone est abandonné."""
    if geometrie.type == "polygone" and geometrie.trous:
        if type_catalogue.slug not in AVEC_TROUS:
            raise ValidationMetierError("Seule une zone permacole peut avoir des parties soustraites")
        geometrie = geometrie.model_copy(update={"trous": zones_service.trous_contenus(geometrie)})
    return geometrie.model_dump()


def _verifier_posable(type_catalogue: TypeCatalogue, terrain: Terrain) -> None:
    """Refuse dans un scénario ce qui appartient au terrain, ou à une autre échelle."""
    if type_catalogue.est_zone == ZONE_DE_SOL:
        raise ValidationMetierError("Une zone de sol appartient au terrain, pas à un scénario")
    if type_catalogue.est_zone == ZONE_TERRAIN:
        raise ValidationMetierError("Un terrain s'intègre au territoire, il ne se dessine pas")
    if terrain.echelle not in type_catalogue.echelles:
        raise ValidationMetierError(f"« {type_catalogue.libelle} » ne se pose pas sur un {terrain.echelle}")


def creer_zone_sol(session: Session, terrain: Terrain, data: ElementCreate) -> Element:
    """Zone de sol : décrit le terrain, commune à tous ses scénarios."""
    type_catalogue = catalogue_service.obtenir_type(session, data.type_catalogue)
    if type_catalogue.est_zone != ZONE_DE_SOL:
        raise ValidationMetierError(f"« {type_catalogue.libelle} » n'est pas une zone de sol")
    catalogue_service.valider_primitive(type_catalogue, data.primitive_geometrique, data.geometrie.type)
    element = Element(
        terrain_id=terrain.id,
        type_catalogue=data.type_catalogue,
        categorie_erp=type_catalogue.categorie_erp_defaut,
        primitive_geometrique=data.primitive_geometrique,
        geometrie=_geometrie(type_catalogue, data.geometrie),
        attributs=catalogue_service.valider_attributs(type_catalogue, data.attributs),
        nom=data.nom,
        description=data.description,
    )
    session.add(element)
    session.flush()
    return element


def construire_element(session: Session, scenario_id: int, data: ElementCreate):
    """Valide et insère un Element, SANS recalcul des zones (usage : import en
    masse, où un seul recalcul est fait à la fin). Retourne (element, type)."""
    type_catalogue = catalogue_service.obtenir_type(session, data.type_catalogue)
    _verifier_posable(type_catalogue, obtenir_scenario(session, scenario_id).terrain)
    catalogue_service.valider_primitive(
        type_catalogue, data.primitive_geometrique, data.geometrie.type
    )
    attributs = catalogue_service.valider_attributs(type_catalogue, data.attributs)
    element = Element(
        scenario_id=scenario_id,
        type_catalogue=data.type_catalogue,
        categorie_erp=_categorie_erp(type_catalogue, data.categorie_erp),
        primitive_geometrique=data.primitive_geometrique,
        geometrie=_geometrie(type_catalogue, data.geometrie),
        attributs=attributs,
        nom=data.nom,
        description=data.description,
        parent_id=data.parent_id,
    )
    session.add(element)
    baissieres.completer(session, element)
    session.flush()
    return element, type_catalogue


def creer_element(session: Session, scenario_id: int, data: ElementCreate) -> Element:
    obtenir_scenario(session, scenario_id)
    element, type_catalogue = construire_element(session, scenario_id, data)
    if type_catalogue.est_zone is not None:
        zones_service.verifier_toutes_appartenances(session, scenario_id)
        if type_catalogue.est_zone == "permacole":
            zones_service.detecter_chevauchements(session, scenario_id, element)
    else:
        zones_service.verifier_appartenance(session, element)
    session.flush()
    return element


def obtenir_supprime(session: Session, element_id: int) -> ElementSupprime:
    supprime = session.get(ElementSupprime, element_id)
    if supprime is None:
        raise IntrouvableError(f"Élément {element_id} introuvable parmi les éléments supprimés")
    return supprime


def restaurer_element(session: Session, element_id: int) -> Element:
    """Réinsère un élément supprimé tel qu'il était, avec son id d'origine
    (annulation) : apparence, liaisons, relevés terrain, rendements, enfants."""
    supprime = obtenir_supprime(session, element_id)
    contenu = supprime.contenu
    element = depuis_ligne(Element, contenu["element"])
    # Les relevés et rendements reprennent leur date, pas leur id (réattribuable).
    element.geometrie_snapshots = [
        depuis_ligne(GeometrieSnapshot, {**s, "id": None}) for s in contenu["geometrie_snapshots"]
    ]
    element.rendement_snapshots = [
        depuis_ligne(RendementSnapshot, {**s, "id": None}) for s in contenu["rendement_snapshots"]
    ]
    if element.parent_id is not None and session.get(Element, element.parent_id) is None:
        element.parent_id = None  # groupe supprimé depuis
    session.add(element)
    if element.type_catalogue == baissieres.BAISSIERE and element.scenario_id is not None:
        baissieres.numeroter(session, element)  # numéro peut-être repris depuis
    # Enfants rendus au groupe, sauf ceux déplacés ailleurs entre-temps.
    for enfant in session.scalars(select(Element).where(Element.id.in_(contenu["enfants_ids"]))):
        if enfant.parent_id == element.parent_id:
            enfant.parent_id = element.id
    # Le modelé du terrain de l'ouvrage a disparu avec lui : à recalculer.
    if element.scenario_id is not None:
        obtenir_scenario(session, element.scenario_id).empreinte_modele = None
    session.delete(supprime)
    session.flush()
    if element.type_catalogue == TERRAIN_INTEGRE:  # ses limites ont pu changer depuis
        session.refresh(element, ["terrain"])
        actualiser(element, session.get(Terrain, reference(element)), element.terrain)
        session.flush()
    return element


def obtenir_element(session: Session, element_id: int) -> Element:
    element = session.get(Element, element_id)
    if element is None:
        raise IntrouvableError(f"Élément {element_id} introuvable")
    return element


def _verifier_terrain_integre(element: Element, champs: dict) -> None:
    """Nom et limites viennent du terrain lui-même ; le reste se renseigne ici."""
    if {"geometrie", "nom", "parent_id"} & champs.keys():
        raise ValidationMetierError("Le nom et les limites d'un terrain intégré se modifient depuis ce terrain")
    if champs.get("attributs") is not None:
        champs["attributs"].update({c: element.attributs[c] for c in ("terrain_id", "code")})


def modifier_element(session: Session, element_id: int, data: ElementUpdate) -> Element:
    element = obtenir_element(session, element_id)
    champs = data.model_dump(exclude_unset=True)
    if element.type_catalogue == TERRAIN_INTEGRE:
        _verifier_terrain_integre(element, champs)

    # Changement de type (reclassement) : la primitive de l'élément doit être
    # autorisée par le type cible ; on réinitialise les attributs (schéma
    # différent) et la catégorie ERP par défaut du nouveau type.
    type_change = bool(
        champs.get("type_catalogue") and data.type_catalogue != element.type_catalogue
    )
    if type_change:
        # Seuls les éléments libres peuvent être typés (et l'inverse, pour que
        # l'annulation revienne à « élément libre »). On ne retype pas un élément
        # déjà en place, pour éviter la confusion.
        if element.type_catalogue != "element_libre" and data.type_catalogue != "element_libre":
            raise ValidationMetierError(
                "Seuls les éléments libres peuvent changer de type ; "
                "utilisez l'annulation (Ctrl+Z) pour revenir en arrière."
            )
        nouveau_type = catalogue_service.obtenir_type(session, data.type_catalogue)
        _verifier_posable(nouveau_type, element.scenario.terrain if element.scenario else element.terrain)
        catalogue_service.valider_primitive(
            nouveau_type, element.primitive_geometrique, element.geometrie["type"]
        )
        element.type_catalogue = data.type_catalogue
        if "attributs" not in champs:
            element.attributs = {}
        if "categorie_erp" not in champs:
            element.categorie_erp = nouveau_type.categorie_erp_defaut

    type_catalogue = catalogue_service.obtenir_type(session, element.type_catalogue)

    if "geometrie" in champs and data.geometrie is not None:
        if data.geometrie.type != element.primitive_geometrique:
            raise ValidationMetierError(
                f"La nouvelle géométrie '{data.geometrie.type}' ne correspond pas "
                f"à la primitive de l'élément '{element.primitive_geometrique}'"
            )
        element.geometrie = _geometrie(type_catalogue, data.geometrie)
    if "attributs" in champs and data.attributs is not None:
        avant = element.attributs or {}
        element.attributs = catalogue_service.valider_attributs(type_catalogue, champs["attributs"])
        if element.type_catalogue == baissieres.ZONE_BAISSIERES:
            baissieres.propager_dimensions(session, element, avant)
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
    element.categorie_erp = _categorie_erp(type_catalogue, element.categorie_erp)

    session.flush()
    if element.scenario_id is not None:
        if type_change:
            # Bascule zone/non-zone : recalcul global des appartenances (des
            # éléments pointaient peut-être vers cet élément, ou le feront).
            zones_service.verifier_toutes_appartenances(session, element.scenario_id)
            if type_catalogue.est_zone == "permacole":
                zones_service.detecter_chevauchements(session, element.scenario_id, element)
        elif "geometrie" in champs:
            if type_catalogue.est_zone is not None:
                zones_service.verifier_toutes_appartenances(session, element.scenario_id)
                if type_catalogue.est_zone == "permacole":
                    zones_service.detecter_chevauchements(session, element.scenario_id, element)
            else:
                zones_service.verifier_appartenance(session, element)
    session.flush()
    return element


def supprimer_element(session: Session, element_id: int) -> None:
    """Supprime un élément, en gardant son état complet pour l'annulation."""
    element = obtenir_element(session, element_id)
    enfants = session.scalars(select(Element).where(Element.parent_id == element_id)).all()
    session.execute(
        delete(ElementSupprime).where(
            ElementSupprime.supprime_le < maintenant() - CONSERVATION_SUPPRIMES
        )
    )
    session.add(
        ElementSupprime(
            element_id=element.id,
            scenario_id=element.scenario_id,
            terrain_id=element.terrain_id,
            contenu={
                "element": en_ligne(element),
                "geometrie_snapshots": [en_ligne(s) for s in element.geometrie_snapshots],
                "rendement_snapshots": [en_ligne(s) for s in element.rendement_snapshots],
                "enfants_ids": [e.id for e in enfants],
            },
        )
    )
    # Rattache les enfants au grand-parent plutôt que de les supprimer.
    for enfant in enfants:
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
