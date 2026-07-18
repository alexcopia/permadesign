from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Terrain
from ..schemas.terrain import TerrainCreate, TerrainUpdate
from .erreurs import IntrouvableError


def creer_terrain(session: Session, data: TerrainCreate) -> Terrain:
    terrain = Terrain(nom=data.nom, ancrage_lat=data.ancrage_lat, ancrage_lon=data.ancrage_lon)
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
