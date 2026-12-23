"""Repères géographiques d'un terrain (spec 3.2) : grille ↔ local ↔ GPS.

- **Grille** : coordonnées de conception, en cellules (x vers la droite, y vers
  le bas à rotation nulle), stockées dans les géométries des éléments.
- **Local** : mètres est/nord depuis l'ancrage GPS du terrain (projection
  équirectangulaire locale, suffisante à l'échelle d'un terrain). C'est le
  repère du MNT : il ne dépend ni de la taille de cellule ni de la rotation.
- **GPS** : latitude/longitude WGS84.

`rotation_deg` oriente la grille par rapport au nord géographique, avec la même
convention que la boussole du canvas : dans le repère de grille, le nord vaut
(sin t, −cos t) et l'est (cos t, sin t). À rotation nulle : est → +x, nord → −y.
Miroir exact de `frontend/src/utils/geo.ts`.
"""

import math

M_PAR_DEG_LAT = 110540.0  # mètres par degré de latitude (approx.)
M_PAR_DEG_LON_EQUATEUR = 111320.0


def m_par_deg_lon(lat: float) -> float:
    return M_PAR_DEG_LON_EQUATEUR * math.cos(math.radians(lat))


def decimales_grille(taille_cellule_m: float) -> int:
    """Décimales d'une coordonnée de grille, pour rester au centimètre : 2 jusqu'à des
    cellules de 1 m, davantage pour les grandes cellules d'un territoire."""
    return 2 + max(0, math.ceil(math.log10(taille_cellule_m)))


def grille_vers_local(
    x: float, y: float, taille_cellule_m: float, rotation_deg: float = 0.0
) -> tuple[float, float]:
    """Cellules de grille → (est_m, nord_m) depuis l'ancrage."""
    t = math.radians(rotation_deg)
    gx, gy = x * taille_cellule_m, y * taille_cellule_m
    return gx * math.cos(t) + gy * math.sin(t), gx * math.sin(t) - gy * math.cos(t)


def local_vers_grille(
    est_m: float, nord_m: float, taille_cellule_m: float, rotation_deg: float = 0.0
) -> tuple[float, float]:
    """(est_m, nord_m) → cellules de grille (inverse de grille_vers_local)."""
    t = math.radians(rotation_deg)
    gx = est_m * math.cos(t) + nord_m * math.sin(t)
    gy = est_m * math.sin(t) - nord_m * math.cos(t)
    return gx / taille_cellule_m, gy / taille_cellule_m


def local_vers_gps(est_m: float, nord_m: float, lat0: float, lon0: float) -> tuple[float, float]:
    return lat0 + nord_m / M_PAR_DEG_LAT, lon0 + est_m / m_par_deg_lon(lat0)


def gps_vers_local(lat: float, lon: float, lat0: float, lon0: float) -> tuple[float, float]:
    return (lon - lon0) * m_par_deg_lon(lat0), (lat - lat0) * M_PAR_DEG_LAT
