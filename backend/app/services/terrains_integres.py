"""Terrains intégrés à un territoire : chacun y est un élément (type
`terrain_integre`), à l'image de ses limites, de son nom et de son code.

L'élément appartient au territoire (`terrain_id`), donc à tous ses scénarios. Ses
attributs `terrain_id` et `code` désignent le terrain ; ils sont tenus par le serveur.
"""

import numpy as np
import shapely
from shapely.geometry.base import BaseGeometry
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Element, Terrain
from .mnt import TAILLE_GRILLE_DEFAUT
from .reperes import decimales_grille, gps_vers_local, grille_vers_local, local_vers_gps, local_vers_grille

TERRAIN_INTEGRE = "terrain_integre"
# Nature (`est_zone`) de ces éléments.
ZONE_TERRAIN = "terrain"


def contour_grille(terrain: Terrain) -> shapely.Polygon:
    """Limites du terrain dans sa grille ; à défaut, l'emprise carrée par défaut."""
    if terrain.contour and len(terrain.contour) >= 3:
        return shapely.Polygon(terrain.contour).buffer(0)
    return shapely.box(0, 0, TAILLE_GRILLE_DEFAUT, TAILLE_GRILLE_DEFAUT)


def transposer(forme: BaseGeometry, de: Terrain, vers: Terrain) -> BaseGeometry:
    """La même forme au sol, de la grille d'un terrain à celle d'un autre."""

    def convertir(points: np.ndarray) -> np.ndarray:
        est, nord = grille_vers_local(points[:, 0], points[:, 1], de.taille_cellule_m, de.rotation_deg)
        lat, lon = local_vers_gps(est, nord, de.ancrage_lat, de.ancrage_lon)
        est, nord = gps_vers_local(lat, lon, vers.ancrage_lat, vers.ancrage_lon)
        return np.column_stack(local_vers_grille(est, nord, vers.taille_cellule_m, vers.rotation_deg))

    return shapely.transform(forme, convertir)


def en_geometrie(forme: BaseGeometry, terrain: Terrain) -> dict:
    """Point, ligne ou polygone de la grille du terrain → géométrie d'élément."""
    decimales = decimales_grille(terrain.taille_cellule_m)

    def points(coords) -> list:
        return [[round(float(x), decimales), round(float(y), decimales)] for x, y in coords]

    if forme.geom_type == "Point":
        x, y = points(forme.coords)[0]
        return {"type": "point", "x": x, "y": y}
    if forme.geom_type == "LineString":
        return {"type": "ligne", "points": points(forme.coords), "mode": "angulaire"}
    geometrie = {"type": "polygone", "points": points(forme.exterior.coords[:-1]), "rayon_angles": 0.0}
    if forme.interiors:
        geometrie["trous"] = [points(anneau.coords[:-1]) for anneau in forme.interiors]
    return geometrie


def reference(element: Element) -> int:
    """Terrain que l'élément représente."""
    return element.attributs["terrain_id"]


def integres(session: Session, territoire: Terrain) -> list[Element]:
    return list(
        session.scalars(
            select(Element)
            .where(Element.terrain_id == territoire.id, Element.type_catalogue == TERRAIN_INTEGRE)
            .order_by(Element.id)
        )
    )


def representations(session: Session, terrain: Terrain) -> list[Element]:
    """Éléments qui représentent ce terrain, un par territoire où il est intégré."""
    return list(
        session.scalars(
            select(Element)
            .where(
                Element.type_catalogue == TERRAIN_INTEGRE,
                Element.attributs["terrain_id"].as_integer() == terrain.id,
            )
            .order_by(Element.id)
        )
    )


def actualiser(element: Element, terrain: Terrain, territoire: Terrain) -> None:
    """Aligne l'élément sur le terrain qu'il représente."""
    forme = transposer(contour_grille(terrain), terrain, territoire)
    if forme.geom_type == "MultiPolygon":  # limites qui se croisent
        forme = max(forme.geoms, key=lambda f: f.area)
    element.geometrie = en_geometrie(shapely.Polygon(forme.exterior), territoire)
    element.nom = terrain.nom
    element.attributs = {**(element.attributs or {}), "terrain_id": terrain.id, "code": terrain.code}


def synchroniser(session: Session, terrain: Terrain) -> None:
    """Après un changement de nom, de code, de limites ou de repère."""
    if terrain.echelle == "territoire":
        for element in integres(session, terrain):
            actualiser(element, session.get(Terrain, reference(element)), terrain)
    else:
        for element in representations(session, terrain):
            actualiser(element, terrain, element.terrain)
    session.flush()
