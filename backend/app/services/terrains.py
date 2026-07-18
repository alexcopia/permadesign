from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Terrain
from ..schemas.terrain import TerrainCreate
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
