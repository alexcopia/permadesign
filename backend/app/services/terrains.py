import math

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Terrain
from ..schemas.terrain import TerrainCreate, TerrainUpdate
from .erreurs import IntrouvableError

TAILLE_CELLULE_DEFAUT = 0.4
M_PAR_DEG_LAT = 110540.0  # mètres par degré de latitude (approx.)


def gps_vers_grille(
    contour_gps: list[tuple[float, float]], taille_cellule_m: float
) -> tuple[float, float, list[list[float]]]:
    """Convertit un polygone GPS en contour de grille (spec 3.2).

    Projection locale équirectangulaire autour du centroïde (ancrage) : est ->
    +x, nord -> -y. Le contour est ainsi centré sur l'ancrage (grille (0,0)).
    Retourne (ancrage_lat, ancrage_lon, contour en cellules de grille).
    """
    lats = [p[0] for p in contour_gps]
    lons = [p[1] for p in contour_gps]
    lat0 = sum(lats) / len(lats)
    lon0 = sum(lons) / len(lons)
    m_par_deg_lon = 111320.0 * math.cos(math.radians(lat0))
    contour = []
    for lat, lon in contour_gps:
        est_m = (lon - lon0) * m_par_deg_lon
        nord_m = (lat - lat0) * M_PAR_DEG_LAT
        contour.append([round(est_m / taille_cellule_m, 2), round(-nord_m / taille_cellule_m, 2)])
    return lat0, lon0, contour


def gps_point_vers_grille(lat: float, lon: float, terrain: Terrain) -> list[float]:
    """Inverse de gps_vers_grille pour un point : GPS -> coordonnées de grille du
    terrain (autour de son ancrage). Utilisé à l'import d'éléments par GPS."""
    m_par_deg_lon = 111320.0 * math.cos(math.radians(terrain.ancrage_lat))
    est_m = (lon - terrain.ancrage_lon) * m_par_deg_lon
    nord_m = (lat - terrain.ancrage_lat) * M_PAR_DEG_LAT
    return [
        round(est_m / terrain.taille_cellule_m, 2),
        round(-nord_m / terrain.taille_cellule_m, 2),
    ]


def creer_terrain(session: Session, data: TerrainCreate, owner_id: int | None = None) -> Terrain:
    contour = None
    if data.contour_gps:
        ancrage_lat, ancrage_lon, contour = gps_vers_grille(
            data.contour_gps, TAILLE_CELLULE_DEFAUT
        )
    else:
        ancrage_lat, ancrage_lon = data.ancrage_lat, data.ancrage_lon
    terrain = Terrain(
        nom=data.nom,
        ancrage_lat=ancrage_lat,
        ancrage_lon=ancrage_lon,
        contour=contour,
        owner_id=owner_id,
    )
    session.add(terrain)
    session.flush()
    return terrain


def lister_terrains(session: Session) -> list[Terrain]:
    return list(session.scalars(select(Terrain).order_by(Terrain.id)))


def obtenir_terrain(session: Session, terrain_id: int) -> Terrain:
    terrain = session.get(Terrain, terrain_id)
    if terrain is None:
        raise IntrouvableError(f"Terrain {terrain_id} introuvable")
    return terrain


def modifier_terrain(session: Session, terrain_id: int, data: TerrainUpdate) -> Terrain:
    """Échelle et rotation modifiables depuis les paramètres du terrain (spec 12.14)."""
    terrain = obtenir_terrain(session, terrain_id)
    for champ, valeur in data.model_dump(exclude_unset=True).items():
        if valeur is not None:
            setattr(terrain, champ, valeur)
    session.flush()
    return terrain
