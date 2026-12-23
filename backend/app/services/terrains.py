import math

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Terrain
from ..schemas.terrain import LimitesUpdate, TerrainCreate, TerrainUpdate
from .codes import premier_libre, proposer_code
from .erreurs import IntrouvableError, ValidationMetierError
from .reperes import decimales_grille, gps_vers_local, grille_vers_local, local_vers_gps, local_vers_grille
from .terrains_integres import synchroniser

TAILLE_CELLULE_DEFAUT = 0.4
# Un territoire tient dans une cinquantaine de cellules : vu en entier, il reste assez
# grand à l'écran pour être dessiné (paliers de zoom, frontend canvas/lod.ts).
CELLULES_TERRITOIRE = 50


def taille_cellule_territoire(contour_gps: list[tuple[float, float]]) -> float:
    """Cellule d'un territoire, d'après son étendue : 1, 2, 5, 10, 20, 50 m…"""
    lat0, lon0 = contour_gps[0]
    points = [gps_vers_local(lat, lon, lat0, lon0) for lat, lon in contour_gps]
    etendue = max(max(axe) - min(axe) for axe in zip(*points))
    souhaitee = max(etendue / CELLULES_TERRITOIRE, 1.0)
    puissance = 10 ** math.floor(math.log10(souhaitee))
    return float(next(m * puissance for m in (1, 2, 5, 10) if m * puissance >= souhaitee * 0.999))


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
    decimales = decimales_grille(taille_cellule_m)
    contour = []
    for lat, lon in contour_gps:
        x, y = local_vers_grille(*gps_vers_local(lat, lon, lat0, lon0), taille_cellule_m)
        contour.append([round(x, decimales), round(y, decimales)])
    return lat0, lon0, contour


def gps_point_vers_grille(lat: float, lon: float, terrain: Terrain) -> list[float]:
    """GPS -> coordonnées de grille du terrain (rotation comprise). Utilisé à
    l'import d'éléments par GPS."""
    est, nord = gps_vers_local(lat, lon, terrain.ancrage_lat, terrain.ancrage_lon)
    x, y = local_vers_grille(est, nord, terrain.taille_cellule_m, terrain.rotation_deg)
    decimales = decimales_grille(terrain.taille_cellule_m)
    return [round(x, decimales), round(y, decimales)]


def grille_vers_gps(x: float, y: float, terrain: Terrain) -> tuple[float, float]:
    """Coordonnées de grille -> (lat, lon), rotation comprise."""
    est, nord = grille_vers_local(x, y, terrain.taille_cellule_m, terrain.rotation_deg)
    return local_vers_gps(est, nord, terrain.ancrage_lat, terrain.ancrage_lon)


def codes_pris(session: Session, sauf_terrain_id: int | None = None) -> set[str]:
    requete = select(Terrain.code)
    if sauf_terrain_id is not None:
        requete = requete.where(Terrain.id != sauf_terrain_id)
    return set(session.scalars(requete).all())


def proposer_code_terrain(session: Session, nom: str, sauf_terrain_id: int | None = None) -> str:
    return proposer_code(nom, codes_pris(session, sauf_terrain_id))


def _verifier_code_libre(session: Session, code: str, sauf_terrain_id: int | None = None) -> None:
    if code in codes_pris(session, sauf_terrain_id):
        raise ValidationMetierError(
            f"Le code {code} est déjà utilisé ; {premier_libre(code.rstrip('0123456789'), codes_pris(session))} est libre"
        )


def creer_terrain(session: Session, data: TerrainCreate, owner_id: int | None = None) -> Terrain:
    # Code saisi : doit être libre ; omis : proposé d'après le nom (before_flush).
    if data.code:
        _verifier_code_libre(session, data.code)
    contour = None
    taille_cellule = TAILLE_CELLULE_DEFAUT
    if data.contour_gps:
        if data.echelle == "territoire":
            taille_cellule = taille_cellule_territoire(data.contour_gps)
        ancrage_lat, ancrage_lon, contour = gps_vers_grille(data.contour_gps, taille_cellule)
    else:
        ancrage_lat, ancrage_lon = data.ancrage_lat, data.ancrage_lon
    terrain = Terrain(
        nom=data.nom,
        code=data.code,
        echelle=data.echelle,
        taille_cellule_m=taille_cellule,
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
    """Nom, code, échelle et rotation modifiables depuis les paramètres du terrain (spec 12.14)."""
    terrain = obtenir_terrain(session, terrain_id)
    if data.code:
        _verifier_code_libre(session, data.code, sauf_terrain_id=terrain.id)
    for champ, valeur in data.model_dump(exclude_unset=True).items():
        if valeur is not None:
            setattr(terrain, champ, valeur)
    session.flush()
    synchroniser(session, terrain)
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
    decimales = decimales_grille(terrain.taille_cellule_m)
    terrain.contour = [[round(x, decimales), round(y, decimales)] for x, y in data.contour]
    session.flush()
    synchroniser(session, terrain)
    return terrain
