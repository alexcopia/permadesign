"""Tracé automatique des baissières d'une zone (calcul pur, mètres locaux).

Les baissières suivent les courbes de niveau, à dénivelé constant de l'une à
l'autre, et se déversent en cascades alternées : le trop-plein de chacune est à
l'extrémité opposée à celui de la précédente, pour que l'eau en excès parcoure
toute la baissière suivante avant de descendre encore.
"""

import math
from collections.abc import Callable
from dataclasses import dataclass

import numpy as np
import shapely
import shapely.ops
from shapely.geometry import LineString, Polygon
from shapely.geometry.base import BaseGeometry

from .geometrie import SEGMENTS_COURBE, echantillonner_ligne

# Espacement au sol selon la pente moyenne : 20 m en pente faible, 5 m dès 15 %.
ESPACEMENT_MAX_M, PENTE_FAIBLE_PCT = 20.0, 2.0
ESPACEMENT_MIN_M, PENTE_FORTE_PCT = 5.0, 15.0
ESPACEMENT_SANS_RELIEF_M = 12.0
# En dessous, les courbes de niveau ne disent plus rien (bruit du relief).
PENTE_PLATE_PCT = 0.3
DENIVELE_MIN_M = 0.05

# Grille du sol : 12 km² au plus.
NOEUDS_MAX = 12_000_000
NIVEAUX_MAX = 300
# Longueur minimale d'une baissière : le dixième de la taille de la zone, borné.
LONGUEUR_MIN_M = (4.0, 20.0)
# Le sol où l'on creuse : relief lissé (le micro-relief s'efface au creusement),
# lu sur des nœuds de 1 m. EXACTEMENT celui du contrôle des pentes inversées
# (frontend, creerSolLisse), quel que soit le pas du relief importé : tracée sur un
# autre sol, une baissière de niveau y paraîtrait remonter.
SIGMA_M = 2.0
PAS_SOL_M = 1.0
RAYON_NOYAU_M = 5.0
# Remontée à partir de laquelle l'eau est retenue (frontend, TOLERANCE_REMONTEE_M).
TOLERANCE_REMONTEE_M = 0.05
# Écart à l'altitude voulue : deux écarts opposés restent sous cette remontée.
TOLERANCE_ALTITUDE_M = 0.02
# Sommets d'une courbe : aussi espacés que possible, pour rester modifiables à la
# main, resserrés seulement là où elle s'écarterait de son altitude.
ECART_SOMMETS_M = (1.0, 8.0)
SOMMETS_CIBLE = 10
# Une baissière en pente ne descend pas de plus de cette part du dénivelé : elle
# rejoindrait la suivante. Plus longue, elle est coupée.
DESCENTE_MAX = 0.5
# Deux baissières ne se rapprochent pas à moins de cette part de l'espacement.
RAPPROCHEMENT_MIN = 0.4
# Part de la longueur que l'on peut ôter pour que le trop-plein tombe dans la
# baissière suivante.
RACCOURCI_MAX = 0.4

Altitude = Callable[[np.ndarray, np.ndarray], np.ndarray]


class TropDeNiveaux(ValueError):
    """Dénivelé trop petit pour la zone."""


class ZoneTropGrande(ValueError):
    """Zone trop étendue pour être tracée d'un coup."""


@dataclass
class Trace:
    points: np.ndarray  # sommets (est, nord), aval à droite en allant de A vers B
    rang: int  # niveau, du plus haut au plus bas
    trop_plein: str  # "A" ou "B"
    niveau: float = 0.0  # altitude voulue à mi-longueur


@dataclass
class Resultat:
    traces: list[Trace]
    denivele_m: float | None  # None : pas de relief exploitable
    pente_pct: float | None
    espacement_m: float


def espacement_conseille(pente_pct: float) -> float:
    t = (pente_pct - PENTE_FAIBLE_PCT) / (PENTE_FORTE_PCT - PENTE_FAIBLE_PCT)
    return ESPACEMENT_MAX_M + min(max(t, 0.0), 1.0) * (ESPACEMENT_MIN_M - ESPACEMENT_MAX_M)


# --- Relief lissé -------------------------------------------------------------


def _lisser(z: np.ndarray, pas: float, rayon: int) -> np.ndarray:
    """Lissage gaussien ; ôte `rayon` nœuds à chaque bord."""
    noyau = np.exp(-0.5 * (np.arange(-rayon, rayon + 1) * pas / SIGMA_M) ** 2)
    noyau /= noyau.sum()
    h, w = z.shape
    z = sum(k * z[i : h - 2 * rayon + i] for i, k in enumerate(noyau))
    return sum(k * z[:, j : w - 2 * rayon + j] for j, k in enumerate(noyau))


def _elargie(zone: BaseGeometry, marge: float) -> tuple[float, float, float, float]:
    e0, n0, e1, n1 = zone.bounds
    return e0 - marge, n0 - marge, e1 + marge, n1 + marge


class ReliefLisse:
    """Altitudes lissées et leur pente, sur une grille couvrant la zone. Nœuds aux
    multiples du pas : au pas de 1 m, ce sont ceux du frontend."""

    def __init__(self, zone: BaseGeometry, altitude: Altitude, pas: float = PAS_SOL_M, marge: float = 10.0):
        e0, n0, e1, n1 = _elargie(zone, marge)
        self.pas = pas
        rayon = math.ceil(RAYON_NOYAU_M / pas)
        colonnes = np.arange(math.floor(e0 / pas) - rayon, math.ceil(e1 / pas) + rayon + 1)
        lignes = np.arange(math.ceil(n1 / pas) + rayon, math.floor(n0 / pas) - rayon - 1, -1)
        if len(colonnes) * len(lignes) > NOEUDS_MAX:
            raise ZoneTropGrande
        self.z = _lisser(altitude(*np.meshgrid(colonnes * pas, lignes * pas)), pas, rayon)
        self.est, self.nord = colonnes[rayon:-rayon] * pas, lignes[rayon:-rayon] * pas
        dn, de = np.gradient(self.z, self.pas)
        self.pente_est, self.pente_nord = de, -dn
        self.dedans = shapely.contains_xy(zone, *np.meshgrid(self.est, self.nord))
        # Mailles de la zone, avec leurs altitudes extrêmes.
        d, z = self.dedans, self.z
        i, j = np.nonzero(d[:-1, :-1] | d[:-1, 1:] | d[1:, :-1] | d[1:, 1:])
        coins = np.stack([z[i, j], z[i, j + 1], z[i + 1, j], z[i + 1, j + 1]])
        self.mailles = i, j, coins.min(axis=0), coins.max(axis=0)

    def _lire(self, valeurs: np.ndarray, p: np.ndarray) -> np.ndarray:
        h, w = valeurs.shape
        fi = np.clip((self.nord[0] - p[:, 1]) / self.pas, 0, h - 1)
        fj = np.clip((p[:, 0] - self.est[0]) / self.pas, 0, w - 1)
        i = np.minimum(fi.astype(int), h - 2)
        j = np.minimum(fj.astype(int), w - 2)
        ti, tj = fi - i, fj - j
        haut = valeurs[i, j] * (1 - tj) + valeurs[i, j + 1] * tj
        bas = valeurs[i + 1, j] * (1 - tj) + valeurs[i + 1, j + 1] * tj
        return haut * (1 - ti) + bas * ti

    def altitude(self, p: np.ndarray) -> np.ndarray:
        return self._lire(self.z, p)

    def gradient(self, p: np.ndarray) -> np.ndarray:
        """Vers l'amont, en m/m."""
        return np.column_stack([self._lire(self.pente_est, p), self._lire(self.pente_nord, p)])


def courbes_de_niveau(relief: ReliefLisse, niveau: float) -> list[LineString]:
    """Courbe de niveau de la grille, dans la zone : chaque maille est coupée en deux
    triangles, traversés chacun par un segment au plus."""
    i, j, bas, haut = relief.mailles
    traversees = (bas < niveau) & (haut >= niveau)
    i, j = i[traversees], j[traversees]

    def arete(i1, j1, i2, j2):
        z1, z2 = relief.z[i1, j1], relief.z[i2, j2]
        coupe = (z1 >= niveau) != (z2 >= niveau)
        t = np.where(coupe, (niveau - z1) / np.where(coupe, z2 - z1, 1.0), 0.0)
        est = relief.est[j1] + t * (j2 - j1) * relief.pas
        return coupe, np.column_stack([est, relief.nord[i1] - t * (i2 - i1) * relief.pas])

    diagonale = arete(i, j, i + 1, j + 1)
    triangles = [
        (arete(i, j, i, j + 1), arete(i, j + 1, i + 1, j + 1), diagonale),
        (arete(i, j, i + 1, j), arete(i + 1, j, i + 1, j + 1), diagonale),
    ]
    segments = [
        np.stack([p1[c1 & c2], p2[c1 & c2]], axis=1)
        for t in triangles
        for (c1, p1), (c2, p2) in ((t[0], t[1]), (t[1], t[2]), (t[0], t[2]))
    ]
    # Arrondi au micromètre : près d'un nœud, des points quasi confondus
    # empêcheraient de raccorder les segments.
    tous = np.round(np.concatenate(segments), 6)
    tous = tous[(tous[:, 0] != tous[:, 1]).any(axis=1)]
    if len(tous) == 0:
        return []
    return _lignes(shapely.line_merge(shapely.multilinestrings(shapely.linestrings(tous))))


def _lignes(geom: BaseGeometry) -> list[LineString]:
    return [g for g in shapely.get_parts(geom, return_index=False) if g.geom_type == "LineString" and g.length > 0]


def _morceaux(geom: BaseGeometry) -> list[LineString]:
    """Lignes d'un résultat de découpe, recousues bout à bout."""
    lignes = _lignes(geom)
    if len(lignes) < 2:
        return lignes
    return _lignes(shapely.line_merge(shapely.multilinestrings(lignes)))


# --- Mise en forme -----------------------------------------------------------


def _ecart_sommets(ligne: LineString) -> float:
    return min(max(ligne.length / SOMMETS_CIBLE, ECART_SOMMETS_M[0]), ECART_SOMMETS_M[1])


def _echantillonner(ligne: LineString, ecart: float) -> np.ndarray:
    nb = max(3, round(ligne.length / ecart) + 1)
    return shapely.get_coordinates(shapely.line_interpolate_point(ligne, np.linspace(0, 1, nb), normalized=True))


def _aval_a_gauche(p: np.ndarray, amont: np.ndarray) -> bool:
    d = np.gradient(p, axis=0)
    return bool((d[:, 0] * amont[:, 1] - d[:, 1] * amont[:, 0]).sum() < 0)


def _courbe(p: np.ndarray) -> np.ndarray:
    return np.array(echantillonner_ligne(p.tolist(), "courbe"))


def _ecart_altitude(p: np.ndarray, relief: ReliefLisse, niveau: float, pente: float, trop_plein: str) -> np.ndarray:
    """Altitude voulue moins altitude du sol, en chaque point de la ligne."""
    s = np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
    vers_trop_plein = (s - s[-1] / 2) * (1 if trop_plein == "B" else -1)
    return niveau - pente * vers_trop_plein - relief.altitude(p)


def _caler(
    p: np.ndarray, relief: ReliefLisse, niveau: float, pente: float, trop_plein: str, limite: float
) -> np.ndarray:
    """Fait glisser chaque sommet dans la pente jusqu'à son altitude : le niveau,
    ou une ligne qui descend de `pente` (m/m) vers le trop-plein."""
    depart = p
    for _ in range(12 if pente else 4):
        g = relief.gradient(p)
        n2 = np.maximum((g**2).sum(axis=1), 1e-6)
        pas = (_ecart_altitude(p, relief, niveau, pente, trop_plein) / n2)[:, None] * g
        # Pas borné : la pente change d'une maille à l'autre.
        p = p + pas * np.minimum(1.0, 2 * relief.pas / np.maximum(np.hypot(*pas.T), 1e-9))[:, None]
        glisse = p - depart
        p = depart + glisse * np.minimum(1.0, limite / np.maximum(np.hypot(*glisse.T), 1e-9))[:, None]
    return p


def _mettre_en_forme(
    ligne: LineString, relief: ReliefLisse, niveau: float, pente: float, trop_plein: str, limite: float
) -> np.ndarray:
    """Sommets de la courbe, resserrés là où elle s'écarte de son altitude."""
    ecart = _ecart_sommets(ligne)
    s = np.linspace(0, ligne.length, max(3, round(ligne.length / ecart) + 1))
    while True:
        p = shapely.get_coordinates(shapely.line_interpolate_point(ligne, s))
        p = _caler(p, relief, niveau, pente, trop_plein, limite)
        erreur = np.abs(_ecart_altitude(_courbe(p), relief, niveau, pente, trop_plein))
        # Pire écart entre deux sommets, bornes comprises.
        n = SEGMENTS_COURBE
        par_intervalle = np.maximum(erreur[:-1].reshape(-1, n).max(axis=1), erreur[n::n])
        longueurs = np.diff(s)
        a_couper = (par_intervalle > TOLERANCE_ALTITUDE_M) & (longueurs >= 2 * ECART_SOMMETS_M[0])
        if not a_couper.any():
            return p
        # Un sommet serré entre deux longs intervalles ferait onduler la courbe.
        while True:
            finales = np.where(a_couper, longueurs / 2, longueurs)
            voisine = np.minimum(np.append(finales[1:], np.inf), np.insert(finales[:-1], 0, np.inf))
            etendus = ~a_couper & (finales > 2.5 * voisine)
            if not etendus.any():
                break
            a_couper |= etendus
        s = np.sort(np.concatenate([s, ((s[:-1] + s[1:]) / 2)[a_couper]]))


def remontees(z: np.ndarray) -> list[tuple[int, int]]:
    """Portions (indices bas et haut) où le sol remonte dans le sens de l'eau : même
    règle que l'alerte de pente inversée (frontend, pentesInversees)."""
    portions = []
    bas = haut = 0
    for i in range(1, len(z)):
        if z[i] > z[haut]:
            haut = i
        if z[i] < z[bas] or z[i] < z[haut] - TOLERANCE_REMONTEE_M:
            if z[haut] - z[bas] > TOLERANCE_REMONTEE_M:
                portions.append((bas, haut))
            bas = haut = i
    if z[haut] - z[bas] > TOLERANCE_REMONTEE_M:
        portions.append((bas, haut))
    return portions


def _portion(trace: Trace, relief: ReliefLisse, pente: float, limite: float, debut: float, fin: float) -> Trace:
    """La baissière réduite à [debut, fin] (m depuis A), à la même place."""
    courbe = LineString(_courbe(trace.points))
    decalage = (debut + fin - courbe.length) / 2 * (1 if trace.trop_plein == "B" else -1)
    niveau = trace.niveau - pente * decalage
    ligne = shapely.ops.substring(courbe, debut, fin)
    points = _mettre_en_forme(ligne, relief, niveau, pente, trace.trop_plein, limite)
    return Trace(points, trace.rang, trace.trop_plein, niveau)


def _sans_remontee(
    trace: Trace, relief: ReliefLisse, pente: float, limite: float, zone: BaseGeometry, longueur_min: float, essais: int = 4
) -> list[Trace]:
    """La baissière si l'eau y coule bien et qu'elle tient dans la zone ; sinon ce
    qu'il en reste sans les passages fautifs (replat, sol trop chahuté)."""
    courbe = LineString(_courbe(trace.points))
    nb = max(9, math.ceil(courbe.length / PAS_SOL_M) + 1)
    s = np.linspace(0, courbe.length, nb)
    sondes = shapely.line_interpolate_point(courbe, s)
    z = relief.altitude(shapely.get_coordinates(sondes))
    if trace.trop_plein == "A":
        fautes = [(nb - 1 - haut, nb - 1 - bas) for bas, haut in remontees(z[::-1])]
    else:
        fautes = remontees(z)
    dehors = ~shapely.covers(zone, sondes)
    if not fautes and not dehors.any():
        return [trace]
    if essais == 0:
        return []
    bon = ~dehors
    for a, b in fautes:
        bon[a : b + 1] = False
    bornes = np.flatnonzero(np.diff(np.concatenate([[False], bon, [False]]).astype(int)))
    gardees = []
    for a, b in zip(bornes[::2], bornes[1::2] - 1, strict=True):
        if s[b] - s[a] >= longueur_min:
            morceau = _portion(trace, relief, pente, limite, s[a], s[b])
            gardees += _sans_remontee(morceau, relief, pente, limite, zone, longueur_min, essais - 1)
    return gardees


# --- Cascades ----------------------------------------------------------------


def _tombent_dans(
    departs: np.ndarray, relief: ReliefLisse, cibles: shapely.STRtree, tolerance: float, portee: float
) -> np.ndarray:
    """L'eau lâchée en chacun des `departs` atteint-elle l'un des segments `cibles` en
    suivant la plus grande pente ?"""
    atteint = np.zeros(len(departs), dtype=bool)
    en_route = np.arange(len(departs))
    p = departs.copy()
    pas = relief.pas / 2
    for _ in range(int(portee / pas)):
        touches = cibles.query(shapely.points(p), predicate="dwithin", distance=tolerance)[0]
        arrives = np.zeros(len(p), dtype=bool)
        arrives[touches] = True
        atteint[en_route[arrives]] = True
        en_route, p = en_route[~arrives], p[~arrives]
        g = relief.gradient(p)
        norme = np.hypot(*g.T)
        coule = norme >= 1e-5
        en_route, p, g, norme = en_route[coule], p[coule], g[coule], norme[coule]
        if len(p) == 0:
            break
        p = p - g / norme[:, None] * pas
    return atteint


def _enchainer(
    traces: list[Trace], relief: ReliefLisse, largeur: float, espacement: float, longueur_min: float, pente: float
) -> None:
    """Rapproche du milieu les trop-pleins qui manqueraient la baissière suivante."""
    par_rang: dict[int, list[Trace]] = {}
    for t in traces:
        par_rang.setdefault(t.rang, []).append(t)
    segments = {
        rang: shapely.STRtree(
            np.concatenate([shapely.linestrings(np.stack([t.points[:-1], t.points[1:]], axis=1)) for t in du_rang])
        )
        for rang, du_rang in par_rang.items()
    }
    for k, trace in enumerate(traces):
        cibles = segments.get(trace.rang + 1)
        if cibles is None:
            continue
        courbe = LineString(_courbe(trace.points))
        longueur = courbe.length
        otes = np.arange(0.0, longueur * RACCOURCI_MAX, 1.0)
        otes = otes[(otes == 0) | (longueur - otes >= longueur_min)]
        sorties = longueur - otes if trace.trop_plein == "B" else otes
        departs = shapely.get_coordinates(shapely.line_interpolate_point(courbe, sorties))
        bons = np.flatnonzero(_tombent_dans(departs, relief, cibles, largeur, 4 * espacement))
        if len(bons) and otes[bons[0]] > 0:
            ote = float(otes[bons[0]])
            bornes = (0.0, longueur - ote) if trace.trop_plein == "B" else (ote, longueur)
            traces[k] = _portion(trace, relief, pente, espacement / 2, *bornes)


def _cote(rang: int) -> str:
    return "B" if rang % 2 == 0 else "A"


def _tronconner(ligne: LineString, longueur_max: float, jour: float) -> list[LineString]:
    """Tronçons égaux d'au plus `longueur_max`, séparés d'un `jour`."""
    nb = math.ceil((ligne.length + jour) / (longueur_max + jour)) if math.isfinite(longueur_max) else 1
    if nb == 1:
        return [ligne]
    pas = (ligne.length + jour) / nb
    return [shapely.ops.substring(ligne, k * pas, (k + 1) * pas - jour) for k in range(nb)]


# --- Tracé -------------------------------------------------------------------


def _paralleles(
    zone: BaseGeometry, contour: BaseGeometry, espacement: float, longueur_min: float
) -> list[Trace]:
    """Sans relief exploitable : lignes droites, parallèles au grand côté."""
    coins = shapely.get_coordinates(shapely.minimum_rotated_rectangle(contour))
    if len(coins) < 5:
        return []
    cotes = np.diff(coins[:4], axis=0)
    longueurs = np.hypot(*cotes.T)
    k = int(np.argmax(longueurs[:2]))
    u = cotes[k] / longueurs[k]
    if u[0] < 0 or (abs(u[0]) < 1e-9 and u[1] < 0):
        u = -u
    v = np.array([u[1], -u[0]])  # à droite de u
    centre = coins[:4].mean(axis=0)
    demi, travers = longueurs[k] / 2 + 1, longueurs[1 - k]
    nb = max(1, int(travers // espacement))
    traces = []
    for rang in range(nb):
        axe = centre + v * (rang - (nb - 1) / 2) * espacement
        for m in _morceaux(zone.intersection(LineString([axe - u * demi, axe + u * demi]))):
            if m.length >= longueur_min:
                p = _echantillonner(m, _ecart_sommets(m))
                traces.append(Trace(p if (p[-1] - p[0]) @ u > 0 else p[::-1], rang, _cote(rang)))
    return traces


def tracer(
    contour: Polygon,
    altitude: Altitude | None,
    largeur: float,
    *,
    obstacles: BaseGeometry | None = None,
    denivele: float | None = None,
    pente_pct: float = 0.0,
    espacement: float | None = None,
    suivi: Callable[[int], None] = lambda nb: None,
) -> Resultat:
    """Baissières de la zone `contour`. `denivele` : entre deux baissières (déduit
    de la pente moyenne s'il manque). `pente_pct` : pente des baissières vers leur
    trop-plein. `espacement` : sans relief seulement. `suivi` : reçoit le nombre de
    baissières tracées, au fil du calcul."""
    # Le bourrelet tient dans la zone, et l'on contourne les autres ouvrages.
    zone = contour.buffer(-min(1.5 * largeur, math.sqrt(contour.area) / 8))
    if obstacles is not None:
        zone = zone.difference(obstacles.buffer(1.5 * largeur))
    # Une baissière en pente s'écarte de sa courbe de niveau : elle peut mordre sur
    # ces marges, sans sortir de la zone ni toucher un ouvrage.
    permis = zone.buffer(largeur / 2)
    longueur_min = min(max(math.sqrt(contour.area) / 10, LONGUEUR_MIN_M[0]), LONGUEUR_MIN_M[1])
    if altitude is None:
        ecart = espacement or ESPACEMENT_SANS_RELIEF_M
        return Resultat(_paralleles(zone, contour, ecart, longueur_min), None, None, ecart)

    relief = ReliefLisse(contour, altitude)
    interieur = relief.dedans
    if not interieur.any():
        return Resultat([], None, None, espacement or ESPACEMENT_SANS_RELIEF_M)
    # Médiane : un talus en bordure ne doit pas resserrer toutes les baissières.
    pente = 100 * float(np.median(np.hypot(relief.pente_est, relief.pente_nord)[interieur]))
    if pente < PENTE_PLATE_PCT and denivele is None:
        ecart = espacement or espacement_conseille(pente)
        return Resultat(_paralleles(zone, contour, ecart, longueur_min), None, pente, ecart)
    if denivele is None:
        denivele = max(DENIVELE_MIN_M, round(pente / 100 * espacement_conseille(pente), 2))
    ecart = denivele / (max(pente, PENTE_PLATE_PCT) / 100)

    haut, bas = float(relief.z[interieur].max()), float(relief.z[interieur].min())
    niveaux = np.arange(haut - denivele / 2, bas, -denivele)
    if len(niveaux) == 0:
        niveaux = np.array([(haut + bas) / 2])
    if len(niveaux) > NIVEAUX_MAX:
        raise TropDeNiveaux(len(niveaux))

    recul = max(3 * largeur, RAPPROCHEMENT_MIN * ecart)
    pente_voulue = pente_pct / 100
    longueur_max = DESCENTE_MAX * denivele / pente_voulue if pente_voulue > 0 else math.inf
    traces: list[Trace] = []
    libre = zone
    for niveau in niveaux:
        morceaux = []
        for courbe in courbes_de_niveau(relief, float(niveau)):
            if courbe.is_ring:
                # Sommet ou cuvette : la boucle est ouverte, l'eau doit en sortir.
                courbe = shapely.ops.substring(courbe, 0, courbe.length - 3 * largeur)
            for m in _morceaux(courbe.intersection(libre)):
                morceaux += _tronconner(m, max(longueur_max, longueur_min), 3 * largeur)
        rang = traces[-1].rang + 1 if traces else 0
        cote = _cote(rang)
        nouvelles: list[Trace] = []
        for m in morceaux:
            if m.length < longueur_min:
                continue
            p = _echantillonner(m, _ecart_sommets(m))
            if _aval_a_gauche(p, relief.gradient(p)):
                m = m.reverse()
            points = _mettre_en_forme(m, relief, float(niveau), pente_voulue, cote, ecart / 2)
            nouvelles += _sans_remontee(
                Trace(points, rang, cote, float(niveau)), relief, pente_voulue, ecart / 2, permis, longueur_min
            )
        if not nouvelles:
            continue
        nouvelles.sort(key=lambda t: float(t.points[:, 0].min()))
        traces += nouvelles
        suivi(len(traces))
        libre = libre.difference(shapely.multilinestrings([LineString(t.points) for t in nouvelles]).buffer(recul))
    _enchainer(traces, relief, largeur, ecart, longueur_min, pente_voulue)
    return Resultat(traces, denivele, pente, ecart)
