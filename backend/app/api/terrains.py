from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_session
from ..schemas.terrain import TerrainCreate, TerrainOut
from ..services import terrains as service

router = APIRouter(prefix="/terrains", tags=["terrains"])


@router.post("", response_model=TerrainOut, status_code=201)
def creer_terrain(data: TerrainCreate, session: Session = Depends(get_session)):
    return service.creer_terrain(session, data)


@router.get("", response_model=list[TerrainOut])
def lister_terrains(session: Session = Depends(get_session)):
    return service.lister_terrains(session)


@router.get("/{terrain_id}", response_model=TerrainOut)
def obtenir_terrain(terrain_id: int, session: Session = Depends(get_session)):
    return service.obtenir_terrain(session, terrain_id)
