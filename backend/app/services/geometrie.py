"""Utilitaires géométriques purs : calculs en coordonnées de grille locale.

Toute ligne en mode courbe est échantillonnée en polyligne dense pour les
calculs (longueur, appartenance, distance) — spec 3.1.
"""

import math

from shapely.affinity import rotate, scale
from shapely.geometry import LineString, Point, Polygon
from shapely.geometry.base import BaseGeometry

from ..schemas.geometrie import Geometrie

SEGMENTS_COURBE = 8


def _catmull_rom(p0, p1, p2, p3, t: float) -> tuple[float, float]:
    t2, t3 = t * t, t * t * t
    return tuple(
        0.5
        * (
            2 * p1[i]
            + (-p0[i] + p2[i]) * t
            + (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2
            + (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3
        )
        for i in (0, 1)
    )


def echantillonner_ligne(points: list, mode: str, segments: int = SEGMENTS_COURBE) -> list:
    """Points de contrôle -> polyligne dense (identité en mode angulaire)."""
    if mode != "courbe" or len(points) < 3:
        return [tuple(p) for p in points]
    etendus = [points[0], *points, points[-1]]
    resultat = []
    for i in range(1, len(etendus) - 2):
        for s in range(segments):
            resultat.append(
                _catmull_rom(etendus[i - 1], etendus[i], etendus[i + 1], etendus[i + 2], s / segments)
            )
    resultat.append(tuple(points[-1]))
    return resultat


def forme_shapely(geometrie: Geometrie) -> BaseGeometry:
    if geometrie.type == "point":
        return Point(geometrie.x, geometrie.y)
    if geometrie.type == "cercle":
        return Point(geometrie.centre_x, geometrie.centre_y).buffer(geometrie.rayon, quad_segs=16)
    if geometrie.type == "ellipse":
        cercle = Point(geometrie.centre_x, geometrie.centre_y).buffer(1.0, quad_segs=16)
        etire = scale(cercle, xfact=geometrie.rayon_x, yfact=geometrie.rayon_y)
        return rotate(etire, math.degrees(geometrie.rotation), origin="centroid")
    if geometrie.type == "polygone":
        forme = Polygon(geometrie.points).buffer(0)
        for trou in geometrie.trous or []:
            forme = forme.difference(Polygon(trou).buffer(0))
        return forme
    return LineString(echantillonner_ligne(geometrie.points, geometrie.mode))


def point_reference(geometrie: Geometrie) -> tuple[float, float]:
    """Centroïde pour polygone, centre pour cercle/ellipse, position pour point,
    milieu (à mi-longueur) pour ligne — spec 7.1."""
    if geometrie.type == "point":
        return (geometrie.x, geometrie.y)
    if geometrie.type in ("cercle", "ellipse"):
        return (geometrie.centre_x, geometrie.centre_y)
    if geometrie.type == "polygone":
        c = Polygon(geometrie.points).buffer(0).centroid
        return (c.x, c.y)
    ligne = LineString(echantillonner_ligne(geometrie.points, geometrie.mode))
    milieu = ligne.interpolate(0.5, normalized=True)
    return (milieu.x, milieu.y)


def longueur(geometrie: Geometrie) -> float | None:
    if geometrie.type != "ligne":
        return None
    return LineString(echantillonner_ligne(geometrie.points, geometrie.mode)).length


def aire(geometrie: Geometrie) -> float | None:
    if geometrie.type == "ligne" or geometrie.type == "point":
        return None
    return forme_shapely(geometrie).area


def distance_vol_oiseau(a: Geometrie, b: Geometrie) -> float:
    xa, ya = point_reference(a)
    xb, yb = point_reference(b)
    return math.hypot(xb - xa, yb - ya)


def calculer_ecart(esquisse: Geometrie, capture: Geometrie) -> dict:
    """Écart entre deux stades, dépendant de la primitive (spec 6.2)."""
    resultat: dict = {"primitive": esquisse.type}
    xa, ya = point_reference(esquisse)
    xb, yb = point_reference(capture)
    resultat["deplacement"] = math.hypot(xb - xa, yb - ya)

    if esquisse.type in ("cercle", "ellipse"):
        resultat["variation_aire"] = (aire(capture) or 0) - (aire(esquisse) or 0)
    elif esquisse.type == "polygone":
        forme_a = forme_shapely(esquisse)
        forme_b = forme_shapely(capture)
        resultat["variation_aire"] = forme_b.area - forme_a.area
        resultat["taux_recouvrement"] = (
            forme_a.intersection(forme_b).area / forme_a.area if forme_a.area > 0 else 0.0
        )
    elif esquisse.type == "ligne":
        resultat["variation_longueur"] = (longueur(capture) or 0) - (longueur(esquisse) or 0)
    return resultat
