"""Découpe de deux zones qui se chevauchent (spec 5.3) : pur, en cellules de grille.

- `imbriquee` : la petite est dans la grande, dont on peut la soustraire ;
- `partager` : chaque zone garde la moitié du chevauchement, de son côté.
"""

from collections.abc import Callable

import numpy as np
import shapely
from shapely.geometry import LineString, Polygon
from shapely.geometry.base import BaseGeometry

# Les sommets s'accrochent aux contours, au centième près : un recouvrement plus
# étroit n'est pas un chevauchement, un reste plus étroit n'est pas une zone.
TOLERANCE = 0.01
GRILLE = 1e-6
TRIANGLES_MIN = 500


def morceaux(forme: BaseGeometry) -> list[Polygon]:
    """Polygones de la forme, le plus grand d'abord, sans les liserés."""
    parties = [p for p in shapely.get_parts(forme) if isinstance(p, Polygon)]
    return sorted((p for p in parties if not p.buffer(-TOLERANCE).is_empty), key=lambda p: -p.area)


def chevauchement(a: BaseGeometry, b: BaseGeometry) -> list[Polygon]:
    return morceaux(a.intersection(b))


def imbriquee(petite: BaseGeometry, contour_grande: BaseGeometry) -> bool:
    """`contour_grande` : sans ses trous (la petite peut être déjà à cheval sur le sien)."""
    return petite.area < 0.99 * contour_grande.area and contour_grande.buffer(TOLERANCE).contains(petite)


def _bords(partie: Polygon, a: BaseGeometry, b: BaseGeometry) -> tuple[LineString, LineString] | None:
    """Bords du chevauchement, l'un contre le reste de `a`, l'autre contre celui de `b`,
    parcourus dans le même sens. None s'il n'y en a pas exactement un de chaque : les
    zones se croisent, et les abouter les couperait en morceaux."""
    if partie.interiors:
        return None
    points = np.asarray(partie.exterior.coords)
    milieux = shapely.points((points[:-1] + points[1:]) / 2)
    sur_a, sur_b = (shapely.distance(z.boundary, milieux) < 1e-6 for z in (a, b))
    # Le bord d'une zone, à l'intérieur de l'autre, touche le reste de l'autre.
    cotes = np.where(sur_a == sur_b, "", np.where(sur_b, "a", "b"))
    n = len(cotes)
    departs = [i for i in range(n) if cotes[i] == "a" and next((c for c in np.roll(cotes[::-1], i) if c), "") == "b"]
    if len(departs) != 1:
        return None
    cotes, tour = np.roll(cotes, -departs[0]), np.roll(points[:-1], -departs[0], axis=0)
    tour = np.vstack([tour, tour[:1]])
    ra, rb = np.flatnonzero(cotes == "a"), np.flatnonzero(cotes == "b")
    return LineString(tour[: ra[-1] + 2]), LineString(tour[rb[0] : rb[-1] + 2][::-1])


def _par_glissement(partie: Polygon, bord_a: LineString, bord_b: LineString) -> BaseGeometry:
    """La limite glisse d'un bord à l'autre, sommet par sommet : peu de points, mais elle
    peut sortir d'un chevauchement creusé."""
    def reperes(ligne: LineString) -> np.ndarray:
        cumul = np.cumsum(np.hypot(*np.diff(np.asarray(ligne.coords), axis=0).T))
        return np.concatenate([[0], cumul / cumul[-1]])

    s = np.unique(np.concatenate([reperes(bord_a), reperes(bord_b)]).round(9))
    pa, pb = (
        shapely.get_coordinates(shapely.line_interpolate_point(ligne, s, normalized=True)) for ligne in (bord_a, bord_b)
    )

    def part(t: float) -> BaseGeometry:
        limite = pa + t * (pb - pa)
        return shapely.make_valid(Polygon(np.vstack([pa, limite[::-1]]))).intersection(partie)

    return part(_dichotomie(lambda t: part(t).area, partie.area / 2))


def _par_niveaux(partie: Polygon, bord_a: LineString, bord_b: LineString) -> BaseGeometry:
    """La limite est une ligne de niveau d'un relief sans creux ni bosse, à 0 sur `bord_a`
    et à 1 sur `bord_b` : quelle que soit la forme, chaque part tient à son bord."""
    triangles = shapely.get_coordinates(shapely.constrained_delaunay_triangles(partie)).reshape(-1, 4, 2)[:, :3]
    while len(triangles) < TRIANGLES_MIN:
        a, b, c = triangles[:, 0], triangles[:, 1], triangles[:, 2]
        ab, bc, ca = (a + b) / 2, (b + c) / 2, (c + a) / 2
        triangles = np.concatenate([np.stack(t, axis=1) for t in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca))])
    points, sommets = np.unique(triangles.reshape(-1, 2).round(9), axis=0, return_inverse=True)
    sommets = sommets.reshape(-1, 3)

    # Chaque sommet libre est à la moyenne de ses voisins.
    voisins = np.zeros((len(points), len(points)), dtype=bool)
    for i, j in ((0, 1), (1, 2), (2, 0)):
        voisins[sommets[:, i], sommets[:, j]] = voisins[sommets[:, j], sommets[:, i]] = True
    sur_a, sur_b = (shapely.distance(bord, shapely.points(points)) < 1e-7 for bord in (bord_a, bord_b))
    systeme = np.diag(voisins.sum(axis=1).astype(float)) - voisins
    fixes = np.flatnonzero(sur_a | sur_b)
    systeme[fixes] = 0
    systeme[fixes, fixes] = 1
    cote = np.zeros(len(points))
    cote[fixes] = np.where(sur_a & sur_b, 0.5, sur_b)[fixes]
    niveaux = np.linalg.solve(systeme, cote)[sommets]

    ordre = np.argsort(niveaux, axis=1)
    niveaux = np.take_along_axis(niveaux, ordre, axis=1)
    coins = np.take_along_axis(points[sommets], ordre[:, :, None], axis=1)
    aires = shapely.area(shapely.polygons(coins))
    n0, n1, n2 = niveaux.T

    def dessous(t: float) -> float:
        with np.errstate(divide="ignore", invalid="ignore"):
            bas = (t - n0) ** 2 / ((n1 - n0) * (n2 - n0))
            haut = 1 - (n2 - t) ** 2 / ((n2 - n0) * (n2 - n1))
        return float((aires * np.select([t >= n2, t <= n0, t < n1], [1, 0, bas], haut)).sum())

    t = _dichotomie(dessous, partie.area / 2)
    morceaux_a = []
    for (n0, n1, n2), (p0, p1, p2) in zip(niveaux, coins):
        if n2 <= t:
            morceaux_a.append(Polygon([p0, p1, p2]))
        elif n0 < t:
            p02 = p0 + (t - n0) / (n2 - n0) * (p2 - p0)
            if n1 < t:
                morceaux_a.append(Polygon([p0, p1, p1 + (t - n1) / (n2 - n1) * (p2 - p1), p02]))
            else:
                morceaux_a.append(Polygon([p0, p0 + (t - n0) / (n1 - n0) * (p1 - p0), p02]))
    part_a = shapely.union_all(morceaux_a, grid_size=GRILLE)
    # Peu de points, sans quitter le chevauchement : la limite se remodèle ensuite à la main.
    return shapely.coverage_simplify([part_a, partie.difference(part_a)], 0.1, simplify_boundary=False)[0]


def _dichotomie(aire: Callable[[float], float], cible: float) -> float:
    bas, haut = 0.0, 1.0
    for _ in range(40):
        t = (bas + haut) / 2
        bas, haut = (t, haut) if aire(t) < cible else (bas, t)
    return (bas + haut) / 2


def _partager(partie: Polygon, bord_a: LineString, bord_b: LineString) -> BaseGeometry:
    """Part de `a` : la moitié de la surface, côté `bord_a`."""
    part_a = _par_glissement(partie, bord_a, bord_b)
    entieres = len(morceaux(part_a)) == len(morceaux(partie.difference(part_a))) == 1
    if entieres and abs(part_a.area / partie.area - 0.5) < 0.01:
        return part_a
    return _par_niveaux(partie, bord_a, bord_b)


def aboutables(a: BaseGeometry, b: BaseGeometry) -> bool:
    return all(_bords(partie, a, b) for partie in chevauchement(a, b))


def partager(a: BaseGeometry, b: BaseGeometry) -> tuple[BaseGeometry, BaseGeometry] | None:
    """Les deux zones, réduites chacune de la moitié du chevauchement et bord à bord ;
    None si elles ne peuvent pas être aboutées."""
    pour_a, pour_b = [a.difference(b)], [b.difference(a)]
    for partie in chevauchement(a, b):
        bords = _bords(partie, a, b)
        if bords is None:
            return None
        part_a = _partager(partie, *bords)
        pour_a.append(part_a)
        pour_b.append(partie.difference(part_a))
    # Assemblées sur une grille : aux arrondis près, une fente nulle les séparerait.
    return shapely.union_all(pour_a, grid_size=GRILLE), shapely.union_all(pour_b, grid_size=GRILLE)
