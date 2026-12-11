from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Terrain
from ..schemas.terrain import LimitesUpdate, TerrainCreate, TerrainUpdate
from .erreurs import IntrouvableError
from .reperes import gps_vers_local, grille_vers_local, local_vers_gps, local_vers_grille

TAILLE_CELLULE_DEFAUT = 0.4


def gps_vers_grille(
    contour_gps: list[tuple[float, float]], taille_cellule_m: float
) -> tuple[float, float, list[list[float]]]:
    """Convertit un polygone GPS en contour de grille (spec 3.2).

    L'ancrage est la moyenne des sommets ; la grille d'un terrain neuf n'est pas
    tournée (est -> +x, nord -> -y), voir services/reperes.py.
    Retourne (ancrage_lat, ancrage_lon, contour en cellules de grille).
    """
    lat0 = sum(p[0] for p in contour_gps) / len(contour_gps)
    lon0 = sum(p[1] for p in contour_gps) / len(contour_gps)
    contour = []
    for lat, lon in contour_gps:
        x, y = local_vers_grille(*gps_vers_local(lat, lon, lat0, lon0), taille_cellule_m)
        contour.append([round(x, 2), round(y, 2)])
    return lat0, lon0, contour


def gps_point_vers_grille(lat: float, lon: float, terrain: Terrain) -> list[float]:
    """GPS -> coordonnées de grille du terrain (rotation comprise). Utilisé à
    l'import d'éléments par GPS."""
    est, nord = gps_vers_local(lat, lon, terrain.ancrage_lat, terrain.ancrage_lon)
    x, y = local_vers_grille(est, nord, terrain.taille_cellule_m, terrain.rotation_deg)
    return [round(x, 2), round(y, 2)]


def grille_vers_gps(x: float, y: float, terrain: Terrain) -> tuple[float, float]:
    """Coordonnées de grille -> (lat, lon), rotation comprise."""
    est, nord = grille_vers_local(x, y, terrain.taille_cellule_m, terrain.rotation_deg)
    return local_vers_gps(est, nord, terrain.ancrage_lat, terrain.ancrage_lon)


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


def modifier_limites(session: Session, terrain: Terrain, data: LimitesUpdate) -> Terrain:
    """Contour et position du terrain. Une translation déplace l'ancrage : tout
    ce qui est en coordonnées de grille (éléments, flux, annotations de tous les
    scénarios) suit le polygone, sans réécriture des géométries. Le MNT, exprimé
    dans le repère local de l'ancrage, est décalé d'autant (à réimporter pour
    couvrir la nouvelle emprise)."""
    de, dn = data.translation_est_m, data.translation_nord_m
    if de or dn:
        terrain.ancrage_lat, terrain.ancrage_lon = local_vers_gps(
            de, dn, terrain.ancrage_lat, terrain.ancrage_lon
        )
        if terrain.mnt is not None:
            terrain.mnt.origine_est_m -= de
            terrain.mnt.origine_nord_m -= dn
    terrain.contour = [[round(x, 2), round(y, 2)] for x, y in data.contour]
    session.flush()
    return terrain
