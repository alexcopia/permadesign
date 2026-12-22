"""Bassin d'alimentation de chaque baissière, sur le relief. Pur.

L'eau de chaque maille descend au plus pentu ; elle appartient à la première
baissière rencontrée. Un creux du relief déborde par son point le plus bas.
"""

import heapq
import math
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Any

import numpy as np
import shapely
from shapely.geometry.base import BaseGeometry

from .trace_baissieres import Altitude, ReliefLisse

VOISINS = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]


# Une couche décrit le terrain par des zones (valeur, forme) ; en cas de recouvrement,
# la dernière l'emporte. Couverture du sol, type de sol…
Couche = Sequence[tuple[Any, BaseGeometry]]
# Part de la surface (ou de la longueur) pour chaque combinaison de valeurs, une par
# couche ; None : hors de toute zone.
Parts = dict[tuple, float]


@dataclass
class BassinReleve:
    surface_m2: float  # hors baissière elle-même
    longueur_m: float
    pente_chemin: float  # m/m, le long du plus long chemin
    pente_pct: float  # médiane du terrain
    tronque: bool  # l'eau arrive aussi d'au-delà du relief importé
    parts: Parts = field(default_factory=dict)


# Relief où chercher l'eau. Sur un grand terrain, ses mailles deviendraient plus
# larges que l'écart entre deux baissières : on se limite alors à leurs environs.
MAILLES_MAX = 1_000_000
PAS_MAX_M = 3.0
AMONT_MIN_M = 500.0


def relief_lisse(emprise: BaseGeometry, altitude: Altitude, pas: float, autour: BaseGeometry) -> ReliefLisse:
    """Relief de l'`emprise`, réduit au besoin aux alentours d'`autour`."""
    if emprise.area > MAILLES_MAX * PAS_MAX_M**2:
        e0, n0, e1, n1 = autour.bounds
        demi = (e1 - e0 + n1 - n0) / 4
        # Marge qui remplit les mailles permises : (largeur + 2 m) x (hauteur + 2 m).
        libre = MAILLES_MAX * PAS_MAX_M**2 - (e1 - e0) * (n1 - n0)
        marge = max(AMONT_MIN_M, math.sqrt(max(demi**2 + libre / 4, 0)) - demi)
        proche = emprise.intersection(shapely.box(e0 - marge, n0 - marge, e1 + marge, n1 + marge))
        emprise = proche if proche.area > 0 else emprise
    # Un relief grossier se lit plus finement : les baissières, elles, sont proches.
    return ReliefLisse(emprise, altitude, max(min(pas, 1.0), math.sqrt(emprise.area / MAILLES_MAX)), marge=0.0)


def _receveurs(z: np.ndarray, puits: np.ndarray, pas: float) -> np.ndarray:
    """Maille où s'écoule chaque maille (elle-même : bord du relief ou puits).

    Inondation par priorité depuis les bords et les puits : chaque creux se remplit
    jusqu'à son débordement. Puis plus grande pente sur la surface remplie ; à
    plat, vers la maille d'où l'inondation est venue."""
    h, w = z.shape
    rempli = z.ravel().tolist()
    vu = bytearray(h * w)
    venue = list(range(h * w))
    bord = np.zeros((h, w), bool)
    bord[[0, -1], :] = bord[:, [0, -1]] = True
    file = [(rempli[k], k) for k in np.flatnonzero(bord | puits).tolist()]
    for _, k in file:
        vu[k] = 1
    heapq.heapify(file)
    while file:
        zk, k = heapq.heappop(file)
        i, j = divmod(k, w)
        for di, dj in VOISINS:
            if 0 <= i + di < h and 0 <= j + dj < w:
                v = k + di * w + dj
                if not vu[v]:
                    vu[v] = 1
                    venue[v] = k
                    if rempli[v] < zk:
                        rempli[v] = zk
                    heapq.heappush(file, (rempli[v], v))

    plein = np.pad(np.array(rempli).reshape(h, w), 1, constant_values=np.inf)
    centre = plein[1:-1, 1:-1]
    receveur = np.array(venue).reshape(h, w)
    indices = np.arange(h * w).reshape(h, w)
    mieux = np.zeros((h, w))
    for di, dj in VOISINS:
        voisin = plein[1 + di : h + 1 + di, 1 + dj : w + 1 + dj]
        pente = (centre - voisin) / (pas * math.hypot(di, dj))
        raide = pente > mieux
        receveur[raide] = indices[raide] + di * w + dj
        mieux[raide] = pente[raide]
    receveur[puits] = indices[puits]
    return receveur.ravel()


def _etiqueter(relief: ReliefLisse, formes: list[tuple[int, BaseGeometry]]) -> np.ndarray:
    """Numéro de la dernière forme qui couvre chaque maille ; 0 : aucune."""
    etiquette = np.zeros(relief.z.shape, int)
    for numero, forme in formes:
        if forme.is_empty:
            continue
        # Seules les mailles de son rectangle peuvent être dedans.
        e0, n0, e1, n1 = forme.bounds
        lignes = slice(*np.searchsorted(-relief.nord, [-n1, -n0 + relief.pas]))
        colonnes = slice(*np.searchsorted(relief.est, [e0, e1 + relief.pas]))
        est, nord = np.meshgrid(relief.est[colonnes], relief.nord[lignes])
        etiquette[lignes, colonnes][shapely.contains_xy(forme, est, nord)] = numero
    return etiquette


def _parts(numeros: list[np.ndarray], couches: Sequence[Couche]) -> Parts:
    """`numeros` : par couche, rang (1…) de la zone de chaque point ; 0 : aucune."""
    tailles = [len(couche) + 1 for couche in couches]
    nombres = np.bincount(np.ravel_multi_index(numeros, tailles))
    parts: Parts = {}
    for k in np.flatnonzero(nombres).tolist():
        rangs = np.unravel_index(k, tailles)
        cle = tuple(couche[r - 1][0] if r else None for r, couche in zip(rangs, couches))
        parts[cle] = parts.get(cle, 0.0) + int(nombres[k]) / numeros[0].size
    return parts


PAS_LONG_M = 0.25


def le_long(axe: BaseGeometry, couches: Sequence[Couche]) -> Parts:
    """Ce que traverse `axe`, en part de sa longueur."""
    n = max(math.ceil(axe.length / PAS_LONG_M), 8)
    points = shapely.line_interpolate_point(axe, (np.arange(n) + 0.5) * axe.length / n)
    numeros = []
    for couche in couches:
        numero = np.zeros(n, int)
        for rang, (_, forme) in enumerate(couche, 1):
            numero[shapely.contains(forme, points)] = rang
        numeros.append(numero)
    return _parts(numeros, couches)


def bassins(
    relief: ReliefLisse,
    baissieres: dict[int, tuple[BaseGeometry, float]],
    autres: list[BaseGeometry],
    couches: Sequence[Couche] = (),
) -> dict[int, BassinReleve]:
    """Bassins des baissières (id → axe, largeur). Les `autres` ouvrages creusés
    arrêtent aussi l'eau. `couches` : ce dont on relève les parts dans chaque bassin."""
    pas = relief.pas
    formes = [(-1, f) for f in autres] + [
        # Assez large pour qu'aucun chemin ne passe entre deux mailles.
        (i + 1, axe.buffer(max(largeur / 2, 0.75 * pas)))
        for i, (axe, largeur) in enumerate(baissieres.values())
    ]
    etiquette = _etiqueter(relief, formes)
    zones = [_etiqueter(relief, [(k, f) for k, (_, f) in enumerate(couche, 1)]).ravel() for couche in couches]
    puits = etiquette.ravel()
    aval = _receveurs(relief.z, etiquette != 0, pas)
    colonnes = relief.z.shape[1]
    i, j = np.divmod(np.arange(aval.size), colonnes)
    distance = pas * np.hypot(i - i[aval], j - j[aval])
    # Chaque tour double la portion de chemin parcourue.
    while True:
        suivant = aval[aval]
        distance = distance + distance[aval]
        if np.array_equal(suivant, aval):
            break
        aval = suivant

    arrivee = np.where(puits == 0, puits[aval], 0)
    z = relief.z.ravel()
    raideur = np.hypot(relief.pente_est, relief.pente_nord).ravel()
    bord = (i == 0) | (i == relief.z.shape[0] - 1) | (j == 0) | (j == colonnes - 1)
    resultat = {}
    for rang, id_ in enumerate(baissieres):
        mailles = np.flatnonzero(arrivee == rang + 1)
        if mailles.size == 0:
            resultat[id_] = BassinReleve(0.0, 0.0, 0.0, 0.0, False)
            continue
        loin = mailles[np.argmax(distance[mailles])]
        longueur = float(distance[loin])
        resultat[id_] = BassinReleve(
            surface_m2=float(mailles.size * pas**2),
            longueur_m=longueur,
            pente_chemin=max(0.0, float(z[loin] - z[aval[loin]]) / longueur),
            pente_pct=100 * float(np.median(raideur[mailles])),
            tronque=bool(bord[mailles].any()),
            parts=_parts([z[mailles] for z in zones], couches) if zones else {},
        )
    return resultat


# Chemin du trop-plein : mêmes règles que sur le plan (frontend utils/baissieres.ts).
PAS_DESCENTE_M = 0.5
DESCENTE_MAX_M = 60.0
GRADIENT_MIN = 1e-4


class Baissieres:
    """Baissières où peut tomber l'eau, indexées."""

    def __init__(self, axes: dict[int, tuple[BaseGeometry, float]]):
        self.ids = list(axes)
        self.axes = np.array([axe for axe, _ in axes.values()], dtype=object)
        self.portees = np.array([largeur / 2 + PAS_DESCENTE_M for _, largeur in axes.values()])
        self.index = shapely.STRtree(self.axes)

    def atteinte(self, p: np.ndarray, sauf: int) -> int | None:
        point = shapely.Point(p)
        proches = self.index.query(point, predicate="dwithin", distance=float(self.portees.max()))
        ecarts = [
            (shapely.distance(self.axes[k], point) - self.portees[k], k) for k in proches if self.ids[k] != sauf
        ]
        ecart, k = min(ecarts, default=(1.0, 0))
        return self.ids[k] if ecart <= 0 else None


def suivante(relief: ReliefLisse, sortie: tuple[float, float], baissieres: Baissieres, de: int) -> int | None:
    """Baissière où tombe, au plus pentu, l'eau sortie en ce point de la baissière `de`."""
    p = np.array([sortie], float)
    for _ in range(int(DESCENTE_MAX_M / PAS_DESCENTE_M)):
        atteinte = baissieres.atteinte(p[0], de)
        if atteinte is not None:
            return atteinte
        gradient = relief.gradient(p)
        norme = float(np.hypot(*gradient[0]))
        if norme < GRADIENT_MIN:
            return None
        p = p - gradient / norme * PAS_DESCENTE_M
    return None
