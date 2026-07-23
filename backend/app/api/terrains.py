from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..db import get_session
from ..dependencies import get_current_user
from ..models import User
from ..schemas.terrain import TerrainCreate, TerrainOut, TerrainUpdate
from ..services import permissions
from ..services import terrains as service

router = APIRouter(prefix="/terrains", tags=["terrains"])


@router.post("", response_model=TerrainOut, status_code=201)
def creer_terrain(
    data: TerrainCreate,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    return service.creer_terrain(session, data, owner_id=user.id)


@router.get("", response_model=list[TerrainOut])
def lister_terrains(
    session: Session = Depends(get_session), user: User = Depends(get_current_user)
):
    return [
        t for t in service.lister_terrains(session) if permissions.terrain_visible(session, t, user)
    ]


@router.get("/{terrain_id}", response_model=TerrainOut)
def obtenir_terrain(
    terrain_id: int,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    terrain = service.obtenir_terrain(session, terrain_id)
    if not permissions.terrain_visible(session, terrain, user):
        raise HTTPException(status_code=403, detail="Accès au terrain refusé")
    return terrain


@router.put("/{terrain_id}", response_model=TerrainOut)
def modifier_terrain(
    terrain_id: int,
    data: TerrainUpdate,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    terrain = service.obtenir_terrain(session, terrain_id)
    if not permissions.peut_editer_terrain(session, terrain, user):
        raise HTTPException(status_code=403, detail="Terrain non modifiable")
    return service.modifier_terrain(session, terrain_id, data)
