"""Modelé du terrain : effet des ouvrages d'un scénario sur le relief.

Le MNT initial du terrain (MntTerrain) n'est jamais modifié : c'est le
préexistant (CMP), commun à tous les scénarios. Chaque ouvrage qui creuse ou
remblaie (mare, fossé, noue, canal, baissière, terrassement — WRK) produit un
**patch Δz** sur une grille locale fine (est/nord, alignée sur le MNT), persisté
dans ModeleTerrainElement avec ses volumes de déblai et de remblai **en place**
(volume compacté, celui du terrain ; pas de foisonnement).

Relief projeté du scénario = MNT initial + Σ patchs. Composition séquentielle :
terrassements d'abord, puis creusements (par id) ; chaque ouvrage est calculé
sur la surface laissée par les précédents (une mare creusée dans une plateforme
part de la plateforme).

Profils (valeurs par défaut quand l'attribut manque) :
- fossé : trapèze, fond plat sur un tiers de la largeur ;
- noue : parabole ;
- canal : trapèze à fond large (60 % de la largeur) ;
- baissière : parabole creusée + bourrelet aval de même section, à la hauteur
  voulue (la terre extraite est remise en cordon côté aval : déblai ≈ remblai) ;
  le bourrelet s'interrompt au trop-plein et ferme l'autre extrémité ;
- mare : berges en pente douce (1V/3H) jusqu'à la profondeur ;
- terrassement : plateforme à la cote cible, raccordée au terrain naturel par
  des talus (pente H/V) ; sans cote saisie, cote d'équilibre déblai = remblai.

Recalcul paresseux : une empreinte des entrées (ouvrages, MNT, repère) est
comparée à celle du dernier calcul (Scenario.empreinte_modele). Si elle a changé,
seuls sont repris les ouvrages dont les entrées propres, ou le relief qu'ils
lisent, ont changé (cf. `_recalculer`) : le résultat est celui d'un calcul complet.
"""

import hashlib
import json
import math
import zlib
from collections.abc import Callable
from dataclasses import dataclass

import numpy as np
import shapely
import shapely.ops
from pydantic import TypeAdapter
from shapely.geometry.base import BaseGeometry
from sqlalchemy.orm import Session

from ..models import Element, ModeleTerrainElement, MntTerrain, Scenario, Terrain
from ..schemas.geometrie import Geometrie
from . import avancement
from .geometrie import forme_shapely
from .mnt import altitudes as altitudes_mnt

_adapter = TypeAdapter(Geometrie)

TERRASSEMENT = "terrassement"
MARE = "mare"
ZONE_BAISSIERES = "zone_baissieres"
# Ouvrages linéaires : (largeur, profondeur) par défaut, en mètres.
LINEAIRES: dict[str, tuple[float, float]] = {
    "fosse": (0.6, 0.4),
    "noue": (1.5, 0.3),
    "canal": (1.0, 0.5),
    "baissiere": (1.2, 0.4),
}
TYPES_MODELE = {TERRASSEMENT, MARE, *LINEAIRES}

PROFONDEUR_MARE_M = 1.0
PENTE_BERGES_MARE = 3.0  # H/V : berges douces
PENTE_TALUS_DEFAUT = 1.5  # H/V
MARGE_TALUS_MAX_M = 30.0
LARGEUR_TROP_PLEIN_M = 1.0

PAS_MIN_M = 0.05
PAS_SURFACE_M = 0.25  # mares, terrassements
NOEUDS_MAX = 400_000

# À incrémenter quand le calcul d'un ouvrage change : les patchs enregistrés avant
# ne sont plus réutilisés (au prochain recalcul du scénario).
VERSION_CALCUL = 1


# --- Grilles et échantillonnage -------------------------------------------


@dataclass
class Grille:
    """Grille locale régulière (nœud (i, j) : est = est0 + j·pas, nord = nord0 − i·pas)."""

    est0: float
    nord0: float
    pas: float
    nb_col: int
    nb_lig: int

    def coordonnees(self) -> tuple[np.ndarray, np.ndarray]:
        est = self.est0 + np.arange(self.nb_col) * self.pas
        nord = self.nord0 - np.arange(self.nb_lig) * self.pas
        return np.meshgrid(est, nord)


def grille_sur(bornes: tuple[float, float, float, float], marge: float, pas: float) -> Grille:
    """Grille couvrant les bornes (est_min, nord_min, est_max, nord_max) + marge,
    au pas demandé, grossi si besoin pour rester sous NOEUDS_MAX."""
    est_min, nord_min, est_max, nord_max = bornes
    largeur = est_max - est_min + 2 * marge
    hauteur = nord_max - nord_min + 2 * marge
    pas = max(pas, PAS_MIN_M, math.sqrt(largeur * hauteur / NOEUDS_MAX))
    return Grille(
        est0=est_min - marge,
        nord0=nord_max + marge,
        pas=pas,
        nb_col=int(math.ceil(largeur / pas)) + 1,
        nb_lig=int(math.ceil(hauteur / pas)) + 1,
    )


def echantillonner(
    valeurs: np.ndarray, est0: float, nord0: float, pas: float, est: np.ndarray, nord: np.ndarray, borner: bool
) -> np.ndarray:
    """Bilinéaire aux points (est, nord) d'une grille (h, w). `borner` : valeurs
    de bord au-delà (MNT) ; sinon 0 hors de la grille (patch Δz)."""
    h, w = valeurs.shape
    fi = (nord0 - nord) / pas
    fj = (est - est0) / pas
    dehors = (fi < 0) | (fi > h - 1) | (fj < 0) | (fj > w - 1)
    fi = np.clip(fi, 0, h - 1)
    fj = np.clip(fj, 0, w - 1)
    i0 = np.minimum(np.floor(fi).astype(int), max(h - 2, 0))
    j0 = np.minimum(np.floor(fj).astype(int), max(w - 2, 0))
    i1 = np.minimum(i0 + 1, h - 1)
    j1 = np.minimum(j0 + 1, w - 1)
    ti = fi - i0
    tj = fj - j0
    resultat = (valeurs[i0, j0] * (1 - tj) + valeurs[i0, j1] * tj) * (1 - ti) + (
        valeurs[i1, j0] * (1 - tj) + valeurs[i1, j1] * tj
    ) * ti
    if not borner:
        resultat = np.where(dehors, 0.0, resultat)
    return resultat


@dataclass
class Patch:
    grille: Grille
    deltas: np.ndarray  # (nb_lig, nb_col), m
    deblai_m3: float
    remblai_m3: float
    cote_cible_m: float | None = None


def surface(mnt: MntTerrain, precedents: list[Patch], est: np.ndarray, nord: np.ndarray) -> np.ndarray:
    """Altitude du relief projeté (MNT + patchs déjà appliqués) aux points."""
    z = echantillonner(
        altitudes_mnt(mnt), mnt.origine_est_m, mnt.origine_nord_m, mnt.pas_m, est, nord, True
    )
    if not precedents:
        return z
    est_min, est_max, nord_min, nord_max = est.min(), est.max(), nord.min(), nord.max()
    for p in precedents:
        g = p.grille
        # Sur un grand terrain, la plupart des ouvrages sont ailleurs.
        if (
            g.est0 > est_max
            or g.nord0 < nord_min
            or g.est0 + (g.nb_col - 1) * g.pas < est_min
            or g.nord0 - (g.nb_lig - 1) * g.pas > nord_max
        ):
            continue
        z = z + echantillonner(p.deltas, g.est0, g.nord0, g.pas, est, nord, False)
    return z


def volumes(deltas: np.ndarray, pas: float) -> tuple[float, float]:
    """(déblai, remblai) en m³, en place."""
    aire = pas * pas
    return float(np.clip(-deltas, 0, None).sum() * aire), float(np.clip(deltas, 0, None).sum() * aire)


# --- Formes en mètres locaux -------------------------------------------------


def forme_locale(geometrie: dict, terrain: Terrain) -> BaseGeometry:
    """Géométrie de grille (cellules) → forme shapely en mètres locaux (est,
    nord), rotation de la grille comprise (cf. reperes.grille_vers_local)."""
    forme = forme_shapely(_adapter.validate_python(geometrie))
    t = math.radians(terrain.rotation_deg or 0.0)
    c = terrain.taille_cellule_m
    cos, sin = math.cos(t), math.sin(t)

    def transformer(xy: np.ndarray) -> np.ndarray:
        gx, gy = xy[:, 0] * c, xy[:, 1] * c
        return np.column_stack([gx * cos + gy * sin, gx * sin - gy * cos])

    return shapely.transform(forme, transformer)


def _lire(attributs: dict | None, cle: str, defaut: float | None) -> float | None:
    valeur = (attributs or {}).get(cle)
    if isinstance(valeur, bool) or not isinstance(valeur, (int, float)) or valeur <= 0:
        return defaut
    return float(valeur)


# Réglés à la mesure : sans effet sur le résultat.
COTE_BLOC = 6  # nœuds
SEGMENTS_MORCEAU = 12


def distance_proche(ligne: BaseGeometry, grille: Grille, portee: float) -> np.ndarray:
    """Distance exacte des nœuds de la grille à la ligne jusqu'à `portee` ; au-delà,
    une valeur quelconque plus grande que `portee`.

    Une longue baissière n'occupe qu'une bande de sa grille : par blocs de nœuds,
    seuls les morceaux de ligne à portée sont mesurés. Le plus proche en fait
    toujours partie, donc le minimum est celui de la ligne entière."""
    points = shapely.get_coordinates(ligne)
    morceaux = np.array(
        [
            shapely.linestrings(points[k : k + SEGMENTS_MORCEAU + 1])
            for k in range(0, len(points) - 1, SEGMENTS_MORCEAU)
        ]
    )
    nb_lig = (grille.nb_lig - 1) // COTE_BLOC + 1
    nb_col = (grille.nb_col - 1) // COTE_BLOC + 1
    est = (grille.est0 + np.arange(nb_col * COTE_BLOC) * grille.pas).reshape(nb_col, COTE_BLOC)
    nord = (grille.nord0 - np.arange(nb_lig * COTE_BLOC) * grille.pas).reshape(nb_lig, COTE_BLOC)
    centres = shapely.points(*np.meshgrid(est.mean(axis=1), nord.mean(axis=1))).ravel()
    demi = (COTE_BLOC - 1) / 2 * grille.pas
    # 1,5 × demi : le coin d'un bloc est à √2 × demi de son centre.
    blocs, voisins = shapely.STRtree(morceaux).query(centres, predicate="dwithin", distance=portee + demi * 1.5)
    lignes, colonnes = np.divmod(blocs, nb_col)
    noeuds = shapely.points(est[colonnes][:, None, :], nord[lignes][:, :, None])
    d = np.full((nb_lig, nb_col, COTE_BLOC, COTE_BLOC), np.inf)
    np.minimum.at(d, (lignes, colonnes), shapely.distance(morceaux[voisins][:, None, None], noeuds))
    return d.swapaxes(1, 2).reshape(nb_lig * COTE_BLOC, nb_col * COTE_BLOC)[: grille.nb_lig, : grille.nb_col]


# --- Profils -----------------------------------------------------------------


def profil_lineaire(type_slug: str, d: np.ndarray, largeur: float, profondeur: float) -> np.ndarray:
    """Δz (≤ 0) du creusement à la distance d (m) de l'axe."""
    w = largeur / 2
    if type_slug == "noue" or type_slug == "baissiere":
        return np.where(d < w, -profondeur * (1 - (d / w) ** 2), 0.0)
    fond = w * (0.6 if type_slug == "canal" else 1 / 3)
    pente = np.clip((w - d) / (w - fond), 0, 1)
    return np.where(d <= fond, -profondeur, -profondeur * pente)


def _ligne_simple(geom: BaseGeometry) -> BaseGeometry:
    """Décalage d'une ligne : le plus long morceau si elle s'est scindée."""
    if geom.geom_type == "MultiLineString":
        return max(geom.geoms, key=lambda g: g.length)
    return geom


def _cote_aval(mnt: MntTerrain, precedents: list[Patch], ligne: BaseGeometry, decalage: float) -> int:
    """+1 si l'aval est à gauche de la ligne (sens de tracé), −1 sinon."""
    moyennes = []
    for signe in (1, -1):
        decalee = _ligne_simple(ligne.offset_curve(signe * decalage))
        n = 24
        pts = [decalee.interpolate(k / (n - 1), normalized=True) for k in range(n)]
        est = np.array([p.x for p in pts])
        nord = np.array([p.y for p in pts])
        moyennes.append(float(surface(mnt, precedents, est, nord).mean()))
    return 1 if moyennes[0] < moyennes[1] else -1


def _axe_avec_trop_plein(
    ligne: BaseGeometry, axe: BaseGeometry, cote: int, rayon: float, trop_plein: str, ouverture: float
) -> BaseGeometry:
    """Axe du bourrelet : ôté sur `ouverture` au trop-plein, prolongé en arc autour
    de l'autre extrémité, pour que l'eau ne sorte que d'un côté."""
    points = shapely.get_coordinates(ligne)
    # Extrémité fermée et direction sortante de la ligne à cet endroit.
    bout, voisin = (points[0], points[1]) if trop_plein == "B" else (points[-1], points[-2])
    dehors = (bout - voisin) / np.hypot(*(bout - voisin))
    sens = -dehors if trop_plein == "B" else dehors  # direction du tracé
    aval = cote * np.array([-sens[1], sens[0]])
    angles = np.radians(np.arange(110, 0, -10))
    arc = bout + rayon * (np.cos(angles)[:, None] * aval + np.sin(angles)[:, None] * dehors)
    reste = max(axe.length - ouverture, 0.0)
    if trop_plein == "B":
        cordon = shapely.get_coordinates(shapely.ops.substring(axe, 0, reste))
        return shapely.LineString(np.vstack([arc, cordon]))
    cordon = shapely.get_coordinates(shapely.ops.substring(axe, axe.length - reste, axe.length))
    return shapely.LineString(np.vstack([cordon, arc[::-1]]))


def _marge_baissiere(attributs: dict) -> float:
    """De l'axe au bord de la grille : creusement, bourrelet et 50 cm."""
    largeur_def, profondeur_def = LINEAIRES["baissiere"]
    w = _lire(attributs, "largeur_m", largeur_def) / 2
    profondeur = _lire(attributs, "profondeur_m", profondeur_def)
    return w + 2 * (w * profondeur / _lire(attributs, "hauteur_bourrelet_m", profondeur)) + 0.5


def calculer_lineaire(
    type_slug: str, ligne: BaseGeometry, attributs: dict, mnt: MntTerrain, precedents: list[Patch]
) -> Patch:
    largeur_def, profondeur_def = LINEAIRES[type_slug]
    largeur = _lire(attributs, "largeur_m", largeur_def)
    profondeur = _lire(attributs, "profondeur_m", profondeur_def)
    w = largeur / 2
    baissiere = type_slug == "baissiere"
    # Baissière : bourrelet accolé côté aval, de même section parabolique que le
    # creusement (2/3·l·p) : plus il est haut, plus il est étroit.
    hauteur = _lire(attributs, "hauteur_bourrelet_m", profondeur)
    wb = w * profondeur / hauteur
    marge = _marge_baissiere(attributs) if baissiere else w + 0.5
    grille = grille_sur(ligne.bounds, marge, min(mnt.pas_m, min(largeur, 2 * wb) / 6 if baissiere else largeur / 6))
    d = distance_proche(ligne, grille, w)
    deltas = profil_lineaire(type_slug, d, largeur, profondeur)
    if baissiere:
        cote = _cote_aval(mnt, precedents, ligne, w + wb)
        axe_bourrelet = _ligne_simple(ligne.offset_curve(cote * (w + wb)))
        trop_plein = attributs.get("trop_plein")
        if trop_plein in ("A", "B"):
            ouverture = _lire(attributs, "largeur_trop_plein_m", LARGEUR_TROP_PLEIN_M) + wb
            axe_bourrelet = _axe_avec_trop_plein(ligne, axe_bourrelet, cote, w + wb, trop_plein, ouverture)
        db = distance_proche(axe_bourrelet, grille, wb)
        remblai_bourrelet = np.where(db < wb, hauteur * (1 - (db / wb) ** 2), 0.0)
        # Le creusement prime au bout fermé, où le bourrelet tourne autour de lui.
        deltas = np.where(deltas < 0, deltas, remblai_bourrelet)
    deblai, remblai = volumes(deltas, grille.pas)
    return Patch(grille, deltas, deblai, remblai)


def calculer_mare(forme: BaseGeometry, attributs: dict, mnt: MntTerrain) -> Patch:
    profondeur = _lire(attributs, "profondeur_m", PROFONDEUR_MARE_M)
    grille = grille_sur(forme.bounds, 0.5, min(mnt.pas_m, PAS_SURFACE_M))
    est, nord = grille.coordonnees()
    pts = shapely.points(est.ravel(), nord.ravel())
    dedans = shapely.contains(forme, pts).reshape(est.shape)
    d_bord = shapely.distance(forme.boundary, pts).reshape(est.shape)
    deltas = np.where(dedans, -np.minimum(profondeur, d_bord / PENTE_BERGES_MARE), 0.0)
    deblai, remblai = volumes(deltas, grille.pas)
    return Patch(grille, deltas, deblai, remblai)


def plateforme(base: np.ndarray, d_ext: np.ndarray, cote: float, pente: float) -> np.ndarray:
    """Surface terrassée : cote dans le polygone, talus de pente H/V au-dehors,
    raccordés au terrain naturel (déblai comme remblai)."""
    return np.clip(base, cote - d_ext / pente, cote + d_ext / pente)


def cote_equilibre(base: np.ndarray, d_ext: np.ndarray, pente: float) -> float:
    """Cote pour laquelle déblai = remblai (bissection : déblai − remblai décroît
    avec la cote)."""
    bas, haut = float(base.min()), float(base.max())
    for _ in range(60):
        milieu = (bas + haut) / 2
        delta = plateforme(base, d_ext, milieu, pente) - base
        if np.clip(-delta, 0, None).sum() > np.clip(delta, 0, None).sum():
            bas = milieu
        else:
            haut = milieu
    return (bas + haut) / 2


def calculer_terrassement(
    forme: BaseGeometry, attributs: dict, mnt: MntTerrain, precedents: list[Patch]
) -> Patch:
    pente = _lire(attributs, "pente_talus", PENTE_TALUS_DEFAUT)
    cote_saisie = (attributs or {}).get("altitude_cible_m")
    cote_saisie = None if isinstance(cote_saisie, bool) or not isinstance(cote_saisie, (int, float)) else float(cote_saisie)
    pas = min(mnt.pas_m, PAS_SURFACE_M)

    # Marge des talus : selon l'amplitude du relief autour de la plateforme.
    apercu = grille_sur(forme.bounds, 2.0, max(pas, 1.0))
    e0, n0 = apercu.coordonnees()
    z0 = surface(mnt, precedents, e0, n0)
    references = [float(z0.min()), float(z0.max())] + ([cote_saisie] if cote_saisie is not None else [])
    amplitude = max(references) - min(references)
    marge = min(MARGE_TALUS_MAX_M, pente * amplitude + 1.0)

    grille = grille_sur(forme.bounds, marge, pas)
    est, nord = grille.coordonnees()
    pts = shapely.points(est.ravel(), nord.ravel())
    d_ext = shapely.distance(forme, pts).reshape(est.shape)  # 0 à l'intérieur
    base = surface(mnt, precedents, est, nord)
    cote = cote_saisie if cote_saisie is not None else cote_equilibre(base, d_ext, pente)
    deltas = plateforme(base, d_ext, cote, pente) - base
    deblai, remblai = volumes(deltas, grille.pas)
    return Patch(grille, deltas, deblai, remblai, cote_cible_m=round(cote, 3))


def calculer_element(
    element: Element, terrain: Terrain, mnt: MntTerrain, precedents: list[Patch]
) -> Patch | None:
    forme = forme_locale(element.geometrie, terrain)
    if forme.is_empty:
        return None
    attributs = element.attributs or {}
    slug = element.type_catalogue
    if slug in LINEAIRES and forme.geom_type == "LineString" and forme.length > 0:
        return calculer_lineaire(slug, forme, attributs, mnt, precedents)
    if slug == MARE and forme.geom_type == "Polygon" and forme.area > 0:
        return calculer_mare(forme, attributs, mnt)
    if slug == TERRASSEMENT and forme.geom_type == "Polygon" and forme.area > 0:
        return calculer_terrassement(forme, attributs, mnt, precedents)
    return None


# --- Scénario : composition, empreinte, persistance --------------------------


def ouvrages(scenario: Scenario) -> list[Element]:
    """Ouvrages modelant le terrain, dans l'ordre de composition."""
    candidats = [e for e in scenario.elements if e.type_catalogue in TYPES_MODELE]
    return sorted(candidats, key=lambda e: (e.type_catalogue != TERRASSEMENT, e.id))


def empreinte(scenario: Scenario) -> str:
    terrain = scenario.terrain
    mnt = terrain.mnt
    donnees = {
        "repere": [terrain.taille_cellule_m, terrain.rotation_deg],
        "mnt": None
        if mnt is None
        else [mnt.importe_le.isoformat() if mnt.importe_le else None, mnt.origine_est_m, mnt.origine_nord_m, mnt.pas_m],
        "ouvrages": [[e.id, e.type_catalogue, e.geometrie, e.attributs] for e in ouvrages(scenario)],
    }
    return hashlib.sha256(json.dumps(donnees, sort_keys=True, default=str).encode()).hexdigest()


def recalculer(session: Session, scenario: Scenario) -> None:
    zones = [
        forme_locale(e.geometrie, scenario.terrain).area
        for e in scenario.elements
        if e.type_catalogue == ZONE_BAISSIERES
    ]
    with avancement.suivre(
        scenario.id, avancement.TERRASSEMENT, total=len(ouvrages(scenario)), surface_m2=sum(zones) or None
    ) as suivi:
        _recalculer(session, scenario, suivi)


def _hacher(*donnees) -> str:
    return hashlib.sha256(json.dumps(donnees, sort_keys=True, default=str).encode()).hexdigest()


def _enregistrable(patch: Patch, scenario_id: int, ordre: int, entrees: str) -> ModeleTerrainElement:
    g = patch.grille
    deltas = patch.deltas.astype("<f4").tobytes()
    return ModeleTerrainElement(
        scenario_id=scenario_id,
        ordre=ordre,
        pas_m=g.pas,
        origine_est_m=g.est0,
        origine_nord_m=g.nord0,
        nb_colonnes=g.nb_col,
        nb_lignes=g.nb_lig,
        deltas=zlib.compress(deltas, 1),
        deblai_m3=round(patch.deblai_m3, 3),
        remblai_m3=round(patch.remblai_m3, 3),
        cote_cible_m=patch.cote_cible_m,
        empreinte_entrees=entrees,
        empreinte_patch=hashlib.sha256(
            repr((g.est0, g.nord0, g.pas, g.nb_col, g.nb_lig)).encode() + deltas
        ).hexdigest(),
    )


def _grille(m: ModeleTerrainElement) -> Grille:
    return Grille(m.origine_est_m, m.origine_nord_m, m.pas_m, m.nb_colonnes, m.nb_lignes)


def _rectangle(g: Grille) -> tuple[float, float, float, float]:
    return g.est0, g.nord0 - (g.nb_lig - 1) * g.pas, g.est0 + (g.nb_col - 1) * g.pas, g.nord0


def _zone_lue(baissiere: Element, terrain: Terrain) -> tuple[float, float, float, float]:
    """Rectangle contenant les points où une baissière lit le relief."""
    marge = _marge_baissiere(baissiere.attributs or {})
    est_min, nord_min, est_max, nord_max = forme_locale(baissiere.geometrie, terrain).bounds
    return est_min - marge, nord_min - marge, est_max + marge, nord_max + marge


def _qui_touchent(rectangles: np.ndarray, zone: tuple[float, float, float, float]) -> list[int]:
    est_min, nord_min, est_max, nord_max = zone
    r = rectangles
    return np.flatnonzero(
        (r[:, 0] <= est_max) & (r[:, 1] <= nord_max) & (r[:, 2] >= est_min) & (r[:, 3] >= nord_min)
    ).tolist()


def _recalculer(session: Session, scenario: Scenario, suivi: Callable[[int], None]) -> None:
    """Recalcule les ouvrages dont les entrées ont changé, garde les autres.

    Entrées d'un ouvrage : les siennes, plus ce qu'il lit du relief laissé par les
    précédents. Un terrassement lit tous les autres terrassements ; une baissière,
    les ouvrages dont la grille touche la sienne (pour savoir où est l'aval) ; les
    autres, rien. Ce relief est comparé par son RÉSULTAT (`empreinte_patch`) : si un
    voisin recalculé n'a pas bougé, la cascade s'arrête là."""
    terrain = scenario.terrain
    mnt = terrain.mnt
    liste = ouvrages(scenario) if mnt is not None else []
    repere = [VERSION_CALCUL, terrain.taille_cellule_m, terrain.rotation_deg]
    if mnt is not None:
        importe_le = mnt.importe_le.isoformat() if mnt.importe_le else None
        repere += [importe_le, mnt.origine_est_m, mnt.origine_nord_m, mnt.pas_m]
    propres = [_hacher(repere, e.type_catalogue, e.geometrie, e.attributs) for e in liste]
    # Les terrassements s'enchaînent : un seul change, tous sont repris, en pleine précision.
    terrassements = [p for p, e in zip(propres, liste) if e.type_catalogue == TERRASSEMENT]
    entrees_terrassements = _hacher(terrassements)
    terrassements_gardes = all(
        e.modele_terrain is not None and e.modele_terrain.empreinte_entrees == entrees_terrassements
        for e in liste[: len(terrassements)]
    )
    exacts: list[Patch] = []

    poses: list[ModeleTerrainElement] = []  # ouvrages déjà composés, et leurs rectangles
    rectangles = np.empty((len(liste), 4))
    lus: dict[int, Patch] = {}

    def lire(k: int) -> Patch:
        """Patch tel qu'enregistré : le même, que l'ouvrage soit gardé ou recalculé."""
        if k not in lus:
            m = poses[k]
            lus[k] = Patch(_grille(m), lire_deltas(m), m.deblai_m3, m.remblai_m3)
        return lus[k]

    for ordre, element in enumerate(liste):
        suivi(ordre)
        modele = element.modele_terrain
        voisins: list[int] = []
        if element.type_catalogue == TERRASSEMENT:
            entrees = entrees_terrassements
            garder = terrassements_gardes
        else:
            if element.type_catalogue == "baissiere":
                voisins = _qui_touchent(rectangles[: len(poses)], _zone_lue(element, terrain))
            entrees = _hacher(propres[ordre], [poses[k].empreinte_patch for k in voisins])
            garder = modele is not None and modele.empreinte_entrees == entrees
        if garder:
            modele.ordre = ordre
        else:
            precedents = exacts if element.type_catalogue == TERRASSEMENT else [lire(k) for k in voisins]
            patch = calculer_element(element, terrain, mnt, precedents)
            if patch is None:
                element.modele_terrain = None
                continue
            if element.type_catalogue == TERRASSEMENT:
                exacts.append(patch)
            modele = element.modele_terrain = _enregistrable(patch, scenario.id, ordre, entrees)
        rectangles[len(poses)] = _rectangle(_grille(modele))
        poses.append(modele)
    suivi(len(liste))
    # Ouvrages devenus autre chose (changement de type), ou terrain sans relief : plus de modelé.
    modelants = {e.id for e in liste}
    for element in scenario.elements:
        if element.id not in modelants and element.modele_terrain is not None:
            element.modele_terrain = None
    scenario.empreinte_modele = empreinte(scenario)
    session.flush()


def a_jour(session: Session, scenario: Scenario) -> bool:
    """Recalcule le modelé si ses entrées ont changé ; True si recalculé."""
    if scenario.empreinte_modele == empreinte(scenario):
        return False
    recalculer(session, scenario)
    return True


def bilan(scenario: Scenario) -> dict:
    """Totaux du scénario (m³, en place). Solde > 0 : terre excédentaire."""
    modeles = [e.modele_terrain for e in scenario.elements if e.modele_terrain is not None]
    deblai = round(sum(m.deblai_m3 for m in modeles), 3)
    remblai = round(sum(m.remblai_m3 for m in modeles), 3)
    return {"deblai_m3": deblai, "remblai_m3": remblai, "solde_m3": round(deblai - remblai, 3)}


def lire_deltas(modele: ModeleTerrainElement) -> np.ndarray:
    """Δz enregistrés, compressés (surtout des zéros) ; les plus anciens ne le sont pas."""
    brut = modele.deltas
    if len(brut) != 4 * modele.nb_lignes * modele.nb_colonnes:
        brut = zlib.decompress(brut)
    return np.frombuffer(brut, dtype="<f4").reshape(modele.nb_lignes, modele.nb_colonnes)


def patch_affichage(modele: ModeleTerrainElement, pas_cible: float) -> dict:
    """Patch pour l'affichage : moyenné par blocs jusqu'à ~pas_cible (le relief
    3D est maillé au pas du MNT, inutile de transférer le pas fin du calcul).
    Les volumes restent ceux du calcul fin."""
    deltas = lire_deltas(modele)
    k = int(pas_cible // modele.pas_m)
    est0, nord0, pas = modele.origine_est_m, modele.origine_nord_m, modele.pas_m
    if k >= 2 and modele.nb_lignes >= 2 * k and modele.nb_colonnes >= 2 * k:
        h, w = modele.nb_lignes // k, modele.nb_colonnes // k
        deltas = deltas[: h * k, : w * k].reshape(h, k, w, k).mean(axis=(1, 3))
        # Nœud d'un bloc = centre des k × k nœuds fins.
        est0 += (k - 1) / 2 * pas
        nord0 -= (k - 1) / 2 * pas
        pas *= k
    return {
        "element_id": modele.element_id,
        "ordre": modele.ordre,
        "pas_m": pas,
        "origine_est_m": est0,
        "origine_nord_m": nord0,
        "nb_colonnes": deltas.shape[1],
        "nb_lignes": deltas.shape[0],
        "deltas": np.ascontiguousarray(deltas, dtype="<f4").tobytes(),
        "deblai_m3": modele.deblai_m3,
        "remblai_m3": modele.remblai_m3,
        "cote_cible_m": modele.cote_cible_m,
    }
