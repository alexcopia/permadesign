"""Modèle numérique de terrain (MNT) : import depuis un fournisseur d'altimétrie,
stockage dans le repère local du terrain, et lecture d'altitudes.

L'emprise importée couvre la parcelle (ou l'emprise par défaut de la grille)
plus une marge de contexte, pour voir le relief alentour. Le repère local
(est/nord) étant aligné sur les axes lat/lon, le rééchantillonnage de la grille
WGS84 du fournisseur vers la grille locale est séparable (bilinéaire).
"""

import math
from datetime import datetime, timezone

import numpy as np
from sqlalchemy.orm import Session

from ..models import MntTerrain, Terrain
from ..ports.altimetrie import AltimetrieErreur, AltimetriePort, BboxWgs84
from .reperes import M_PAR_DEG_LAT, grille_vers_local, m_par_deg_lon

MARGE_CONTEXTE_M = 30.0
# Un territoire reçoit l'ombre de reliefs plus lointains (services/ombres.py).
MARGE_TERRITOIRE_M = 300.0
PAS_MIN_M = 0.5  # résolution native du LiDAR HD
POINTS_MAX = 1024 * 1024  # au-delà, le pas grandit (grands terrains)
# Emprise par défaut d'un terrain sans contour (cf. frontend canvas/emprise.ts).
TAILLE_GRILLE_DEFAUT = 24


def emprise_locale(terrain: Terrain, marge_m: float | None = None) -> tuple[float, float, float, float]:
    """(est_min, est_max, nord_min, nord_max) en mètres locaux, marge comprise."""
    if marge_m is None:
        marge_m = MARGE_TERRITOIRE_M if terrain.echelle == "territoire" else MARGE_CONTEXTE_M
    if terrain.contour and len(terrain.contour) >= 3:
        sommets = [(p[0], p[1]) for p in terrain.contour]
    else:
        n = TAILLE_GRILLE_DEFAUT
        sommets = [(0, 0), (n, 0), (n, n), (0, n)]
    locaux = [grille_vers_local(x, y, terrain.taille_cellule_m, terrain.rotation_deg) for x, y in sommets]
    est = [p[0] for p in locaux]
    nord = [p[1] for p in locaux]
    return min(est) - marge_m, max(est) + marge_m, min(nord) - marge_m, max(nord) + marge_m


def choisir_pas(largeur_m: float, hauteur_m: float) -> float:
    return max(PAS_MIN_M, math.sqrt(largeur_m * hauteur_m / POINTS_MAX))


def _repere(terrain: Terrain) -> tuple:
    """Entrées de l'import : ce qui détermine l'emprise demandée."""
    return (
        terrain.ancrage_lat,
        terrain.ancrage_lon,
        terrain.contour,
        terrain.taille_cellule_m,
        terrain.rotation_deg,
    )


async def importer_mnt(session: Session, terrain: Terrain, port: AltimetriePort) -> MntTerrain:
    """Importe (ou réimporte) le MNT du terrain depuis le fournisseur.

    L'appel réseau peut durer : l'appelant valide (commit) ses écritures AVANT,
    sinon SQLite garde le verrou d'écriture et bloque toutes les autres. Le
    terrain peut donc changer entre-temps : il est relu avant d'enregistrer."""
    repere = _repere(terrain)
    est_min, est_max, nord_min, nord_max = emprise_locale(terrain)
    pas = choisir_pas(est_max - est_min, nord_max - nord_min)
    nb_col = int(math.floor((est_max - est_min) / pas)) + 1
    nb_lig = int(math.floor((nord_max - nord_min) / pas)) + 1

    # Grille demandée au fournisseur : même pas, élargie d'un pas de chaque côté
    # pour que tous les nœuds tombent à l'intérieur des centres de pixels.
    lat0, lon0 = terrain.ancrage_lat, terrain.ancrage_lon
    mpdl = m_par_deg_lon(lat0)
    bbox = BboxWgs84(
        lat_min=lat0 + (nord_min - pas) / M_PAR_DEG_LAT,
        lon_min=lon0 + (est_min - pas) / mpdl,
        lat_max=lat0 + (nord_max + pas) / M_PAR_DEG_LAT,
        lon_max=lon0 + (est_max + pas) / mpdl,
    )
    largeur_px = nb_col + 2
    hauteur_px = nb_lig + 2
    grille = await port.grille(bbox, largeur_px, hauteur_px)
    session.refresh(terrain)
    if _repere(terrain) != repere:
        # Limites modifiées pendant l'appel : ce relief ne correspond plus.
        raise AltimetrieErreur("Le terrain a été modifié pendant l'import du relief")
    source = grille.valeurs.astype(np.float64)
    if np.isnan(source).all():
        raise AltimetrieErreur("Aucune donnée d'altitude disponible sur l'emprise du terrain")
    # Trous résiduels (rares) : comblés par l'altitude moyenne pour ne pas
    # propager de NaN au maillage.
    source = np.where(np.isnan(source), np.nanmean(source), source)

    # Nœuds de la grille locale → indices fractionnaires de pixels (centres).
    est = est_min + np.arange(nb_col) * pas
    nord = nord_max - np.arange(nb_lig) * pas
    lon = lon0 + est / mpdl
    lat = lat0 + nord / M_PAR_DEG_LAT
    dlon = (bbox.lon_max - bbox.lon_min) / largeur_px
    dlat = (bbox.lat_max - bbox.lat_min) / hauteur_px
    fj = (lon - bbox.lon_min) / dlon - 0.5
    fi = (bbox.lat_max - lat) / dlat - 0.5
    altitudes = bilineaire_separable(source, fi, fj).astype("<f4")

    mnt = terrain.mnt or MntTerrain(terrain_id=terrain.id)
    mnt.source = grille.source
    mnt.pas_m = pas
    mnt.origine_est_m = est_min
    mnt.origine_nord_m = nord_max
    mnt.nb_colonnes = nb_col
    mnt.nb_lignes = nb_lig
    mnt.altitudes = altitudes.tobytes()
    mnt.alt_min = float(altitudes.min())
    mnt.alt_max = float(altitudes.max())
    mnt.importe_le = datetime.now(timezone.utc)
    terrain.mnt = mnt
    session.flush()
    return mnt


def bilineaire_separable(valeurs: np.ndarray, fi: np.ndarray, fj: np.ndarray) -> np.ndarray:
    """Échantillonne `valeurs` (h, w) aux lignes fractionnaires `fi` × colonnes
    fractionnaires `fj` (produit cartésien), bornées à l'image."""
    h, w = valeurs.shape
    fi = np.clip(fi, 0, h - 1)
    fj = np.clip(fj, 0, w - 1)
    i0 = np.minimum(np.floor(fi).astype(int), h - 2) if h > 1 else np.zeros_like(fi, dtype=int)
    j0 = np.minimum(np.floor(fj).astype(int), w - 2) if w > 1 else np.zeros_like(fj, dtype=int)
    ti = (fi - i0)[:, None]
    tj = (fj - j0)[None, :]
    i1 = np.minimum(i0 + 1, h - 1)
    j1 = np.minimum(j0 + 1, w - 1)
    a = valeurs[np.ix_(i0, j0)]
    b = valeurs[np.ix_(i0, j1)]
    c = valeurs[np.ix_(i1, j0)]
    d = valeurs[np.ix_(i1, j1)]
    return (a * (1 - tj) + b * tj) * (1 - ti) + (c * (1 - tj) + d * tj) * ti


def altitudes(mnt: MntTerrain) -> np.ndarray:
    return np.frombuffer(mnt.altitudes, dtype="<f4").reshape(mnt.nb_lignes, mnt.nb_colonnes)


def altitude_locale(mnt: MntTerrain, est_m: float, nord_m: float) -> float:
    """Altitude (m) au point local (bilinéaire, bornée à l'emprise du MNT)."""
    fi = np.array([(mnt.origine_nord_m - nord_m) / mnt.pas_m])
    fj = np.array([(est_m - mnt.origine_est_m) / mnt.pas_m])
    return float(bilineaire_separable(altitudes(mnt).astype(np.float64), fi, fj)[0, 0])


def altitude_grille(terrain: Terrain, x: float, y: float) -> float | None:
    """Altitude au point de grille (x, y), ou None si le terrain n'a pas de MNT."""
    if terrain.mnt is None:
        return None
    est, nord = grille_vers_local(x, y, terrain.taille_cellule_m, terrain.rotation_deg)
    return altitude_locale(terrain.mnt, est, nord)
