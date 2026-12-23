"""Territoires (spec 15) : terrains intégrés, et éléments vus d'une carte à l'autre.

Un territoire est un `Terrain` d'échelle « territoire » : relief, scénarios, versions,
droits et calculs d'eau sont les mêmes. Deux lectures, jamais enregistrées, relient les
cartes ; leurs éléments portent un id négatif (rien ne peut les modifier) et leur
`provenance` :

- sur un **terrain**, ce que le scénario de référence de ses territoires pose dans ses
  limites (découpé) : contraintes, ouvrages et continuités dont il hérite ;
- sur un **territoire**, les interfaces des terrains intégrés, d'après leur scénario de
  référence : sorties d'eau et continuités écologiques en bordure.
"""

from collections.abc import Iterator

import shapely
import shapely.ops
from shapely.geometry.base import BaseGeometry
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Element, ElementSupprime, Scenario, Terrain, TypeCatalogue, User
from . import elements as elements_service
from . import permissions
from .baissieres import BAISSIERE, numero_de
from .erreurs import ValidationMetierError
from .geometrie import forme_shapely
from .modele_terrain import MARE
from .scenarios import elements_du_scenario, scenario_de_reference
from .terrains_integres import (
    TERRAIN_INTEGRE,
    actualiser,
    contour_grille,
    en_geometrie,
    integres,
    reference,
    representations,
    transposer,
)

# Au-delà, un terrain est dit entièrement inclus : deux tracés à la main d'une même
# limite ne coïncident jamais tout à fait.
PART_ENTIERE = 0.98
# En deçà, il ne fait que border le territoire.
PART_MIN = 0.02
# Distance à la limite sous laquelle un ouvrage ou une haie intéresse les voisins.
BORDURE_M = 15.0
# Morceau d'élément trop petit pour être montré sur un terrain.
AIRE_MIN_M2, LONGUEUR_MIN_M = 1.0, 1.0
MORCEAUX_MAX = 64

NATURES_LINEAIRES = {"fosse": "Fossé", "noue": "Noue", "canal": "Canal", "ruisseau": "Ruisseau"}
CONTINUITES = {"haie", "bande_boisee"}


# --- Terrains intégrés ---------------------------------------------------------------


def _resume(terrain: Terrain, user: User) -> dict:
    return {
        "id": terrain.id,
        "code": terrain.code,
        "nom": terrain.nom,
        "surface_m2": round(contour_grille(terrain).area * terrain.taille_cellule_m**2),
        "mien": terrain.owner_id == user.id,
        "proprietaire": terrain.owner.nom if terrain.owner else None,
    }


def part_incluse(terrain: Terrain, territoire: Terrain) -> float:
    forme = transposer(contour_grille(terrain), terrain, territoire)
    return forme.intersection(contour_grille(territoire)).area / forme.area if forme.area else 0.0


def candidats(session: Session, territoire: Terrain, user: User) -> list[dict]:
    """Terrains intégrés, puis ceux que l'utilisateur peut lire et qui sont, au moins en
    partie, dans les limites du territoire."""
    deja = {reference(e) for e in integres(session, territoire)}
    resultat = []
    for terrain in session.scalars(select(Terrain).where(Terrain.echelle == "terrain").order_by(Terrain.nom)):
        part = part_incluse(terrain, territoire)
        integre = terrain.id in deja
        if not integre and (part < PART_MIN or not permissions.terrain_visible(session, terrain, user)):
            continue
        resultat.append(
            {
                **_resume(terrain, user),
                "part_incluse": round(part, 3),
                "entier": part >= PART_ENTIERE,
                "integre": integre,
            }
        )
    return sorted(resultat, key=lambda c: (not c["integre"], not c["entier"]))


def _supprime_de(session: Session, territoire: Terrain, terrain_id: int) -> ElementSupprime | None:
    """Dernier retrait de ce terrain, encore restaurable."""
    for supprime in session.scalars(
        select(ElementSupprime)
        .where(ElementSupprime.terrain_id == territoire.id)
        .order_by(ElementSupprime.supprime_le.desc())
    ):
        ligne = supprime.contenu["element"]
        if ligne["type_catalogue"] == TERRAIN_INTEGRE and ligne["attributs"]["terrain_id"] == terrain_id:
            return supprime
    return None


def integrer(session: Session, territoire: Terrain, terrain_ids: list[int], user: User) -> list[Element]:
    """Ajoute des terrains au territoire. Un terrain retiré récemment retrouve ses
    ressources échangeables et ses flux."""
    if territoire.echelle != "territoire":
        raise ValidationMetierError("Seul un territoire peut intégrer des terrains")
    deja = {reference(e) for e in integres(session, territoire)}
    ajoutes = []
    for terrain_id in dict.fromkeys(terrain_ids):
        if terrain_id in deja:
            continue
        terrain = session.get(Terrain, terrain_id)
        if terrain is None or not permissions.terrain_visible(session, terrain, user):
            raise ValidationMetierError(f"Terrain {terrain_id} introuvable ou inaccessible")
        if terrain.echelle != "terrain":
            raise ValidationMetierError(f"« {terrain.nom} » est un territoire, pas un terrain")
        if part_incluse(terrain, territoire) < PART_MIN:
            raise ValidationMetierError(f"« {terrain.nom} » n'est pas dans les limites du territoire")
        retire = _supprime_de(session, territoire, terrain_id)
        if retire is not None:
            ajoutes.append(elements_service.restaurer_element(session, retire.element_id))
            continue
        element = Element(
            terrain_id=territoire.id,
            type_catalogue=TERRAIN_INTEGRE,
            categorie_erp="GNR",
            primitive_geometrique="polygone",
            attributs={"connecteurs": []},
        )
        actualiser(element, terrain, territoire)
        session.add(element)
        ajoutes.append(element)
    session.flush()
    return ajoutes


def retirer(session: Session, territoire: Terrain, terrain_id: int) -> None:
    for element in integres(session, territoire):
        if reference(element) == terrain_id:
            elements_service.supprimer_element(session, element.id)


def territoires_du_terrain(session: Session, terrain: Terrain, user: User) -> list[dict]:
    """Territoires où le terrain est intégré : tous pour son propriétaire (il peut s'en
    retirer), sinon ceux que l'utilisateur peut lire."""
    proprietaire = permissions.peut_editer_terrain(session, terrain, user)
    resultat = []
    for element in representations(session, terrain):
        accessible = permissions.terrain_visible(session, element.terrain, user)
        if accessible or proprietaire:
            resultat.append({**_resume(element.terrain, user), "accessible": accessible})
    return resultat


# --- Éléments vus d'une carte à l'autre ----------------------------------------------


def _scenario_lisible(session: Session, terrain: Terrain, user: User) -> Scenario | None:
    scenario = scenario_de_reference(session, terrain.id)
    return scenario if scenario is not None and permissions.peut_lire(session, scenario, user) else None


def _morceaux(forme: BaseGeometry, dimension: int, cellule_m: float) -> Iterator[BaseGeometry]:
    """Parties simples de la même nature que l'élément, les plus grandes d'abord."""
    parties = [p for p in shapely.get_parts(forme) if not p.is_empty and shapely.get_dimensions(p) == dimension]
    if dimension == 2:
        parties = [p for p in parties if p.area * cellule_m**2 >= AIRE_MIN_M2]
        parties.sort(key=lambda p: -p.area)
    elif dimension == 1:
        parties = [p for p in parties if p.length * cellule_m >= LONGUEUR_MIN_M]
        parties.sort(key=lambda p: -p.length)
    yield from parties[:MORCEAUX_MAX]


def _vu_depuis(element: Element, forme: BaseGeometry, rang: int, vers: Terrain, de: Terrain, **plus) -> dict:
    """Élément d'une autre carte, `forme` étant déjà dans la grille de celle-ci."""
    geometrie = en_geometrie(forme, vers)
    return {
        **elements_service.serialiser(element),
        "id": -(element.id * MORCEAUX_MAX + rang),
        "scenario_id": None,
        "terrain_id": None,
        "primitive_geometrique": geometrie["type"],
        "geometrie": geometrie,
        "visible": True,
        "parent_id": None,
        "zone_permacole_id": None,
        "zones_fonctionnelles_ids": [],
        "modele_terrain": None,
        "derniere_capture": None,
        "dernier_rendement": None,
        "provenance": {
            "terrain_id": de.id,
            "code": de.code,
            "nom": de.nom,
            "echelle": de.echelle,
            "scenario_id": element.scenario_id,
            "element_id": element.id,
        },
        **plus,
    }


def _forme(element: Element) -> BaseGeometry:
    return forme_shapely(elements_service._adapter.validate_python(element.geometrie))


def _herites(session: Session, terrain: Terrain, user: User) -> Iterator[dict]:
    """Ce que les territoires du terrain posent dans ses limites."""
    limites = contour_grille(terrain)
    for representation in representations(session, terrain):
        territoire = representation.terrain
        scenario = _scenario_lisible(session, territoire, user)
        if scenario is None:
            continue
        for element in elements_du_scenario(session, scenario):
            if element.type_catalogue in (TERRAIN_INTEGRE, "groupe"):
                continue
            forme = transposer(_forme(element), territoire, terrain)
            if not forme.intersects(limites):
                continue
            dedans = forme.intersection(limites)
            dimension = shapely.get_dimensions(forme)
            for rang, morceau in enumerate(_morceaux(dedans, dimension, terrain.taille_cellule_m)):
                yield _vu_depuis(element, morceau, rang, terrain, territoire)


def _extremite(ligne: shapely.LineString, bout: str) -> shapely.Point:
    return shapely.Point(ligne.coords[0 if bout == "A" else -1])


def _franchissements(element: Element, forme: BaseGeometry, bord: BaseGeometry, proche: float) -> list[tuple]:
    """(point, attributs) des passages d'eau d'un ouvrage à la limite de son terrain."""
    slug, attributs = element.type_catalogue, element.attributs or {}
    if slug == BAISSIERE:
        if attributs.get("trop_plein") not in ("A", "B"):
            return []
        sortie = _extremite(forme, attributs["trop_plein"])
        return [(sortie, {"nature": "Exutoire de baissière", "sens": "Sortie"})] if sortie.distance(bord) <= proche else []
    if slug == MARE:
        if forme.distance(bord) > proche:
            return []
        return [(shapely.ops.nearest_points(bord, forme)[1], {"nature": "Trop-plein de mare", "sens": "Sortie"})]
    if slug in NATURES_LINEAIRES:
        nature = {"nature": NATURES_LINEAIRES[slug]}
        traversees = [p for p in shapely.get_parts(forme.intersection(bord)) if p.geom_type == "Point"]
        if not traversees:
            traversees = [p for p in (_extremite(forme, "A"), _extremite(forme, "B")) if p.distance(bord) <= proche]
        return [(p, nature) for p in traversees]
    return []


def _nom(element: Element, types: dict[str, TypeCatalogue]) -> str:
    numero = numero_de(element.attributs) if element.type_catalogue == BAISSIERE else None
    return element.nom or (f"BS {numero}" if numero else types[element.type_catalogue].libelle)


def _interfaces(session: Session, territoire: Terrain, user: User) -> Iterator[dict]:
    """Sorties d'eau et continuités en bordure des terrains intégrés."""
    types = {t.slug: t for t in session.scalars(select(TypeCatalogue))}
    for representation in integres(session, territoire):
        terrain = session.get(Terrain, reference(representation))
        scenario = _scenario_lisible(session, terrain, user)
        if scenario is None:
            continue
        bord = contour_grille(terrain).exterior
        proche = BORDURE_M / terrain.taille_cellule_m
        for element in elements_du_scenario(session, scenario):
            forme = _forme(element)
            nom = f"{terrain.code} · {_nom(element, types)}"
            for rang, (point, attributs) in enumerate(_franchissements(element, forme, bord, proche), start=1):
                yield _vu_depuis(
                    element, transposer(point, terrain, territoire), rang, territoire, terrain,
                    type_catalogue="franchissement_eau", attributs=attributs, nom=nom,
                )
            bordure = element.type_catalogue in CONTINUITES or element.type_catalogue == MARE
            if bordure and forme.distance(bord) <= proche:
                plus = {"nom": nom}
                if element.type_catalogue == MARE:
                    permanente = (element.attributs or {}).get("permanente")
                    plus |= {"type_catalogue": "mare_bordure", "attributs": {"permanente": permanente}}
                yield _vu_depuis(element, transposer(forme, terrain, territoire), 0, territoire, terrain, **plus)


def elements_associes(session: Session, terrain: Terrain, user: User) -> list[dict]:
    lecture = _interfaces if terrain.echelle == "territoire" else _herites
    return list(lecture(session, terrain, user))
