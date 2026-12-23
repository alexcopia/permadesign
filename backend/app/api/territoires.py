"""Territoires : terrains intégrés, éléments vus d'une carte à l'autre, ombres portées."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..db import SESSION
from ..dependencies import exiger_editeur_scenario, get_current_user
from ..models import Scenario, Terrain, User
from ..schemas.element import ElementOut
from ..schemas.territoire import (
    IntegrationRequest,
    OmbresOut,
    OmbresRequest,
    TerrainCandidatOut,
    TerritoireDuTerrainOut,
)
from ..services import ombres, permissions
from ..services import territoires as service
from ..services import terrains as terrains_service

router = APIRouter(tags=["territoires"])


def terrain_lisible(
    terrain_id: int, session: Session = SESSION, user: User = Depends(get_current_user)
) -> Terrain:
    terrain = terrains_service.obtenir_terrain(session, terrain_id)
    if not permissions.terrain_visible(session, terrain, user):
        raise HTTPException(status_code=403, detail="Accès au terrain refusé")
    return terrain


def territoire_editable(
    terrain_id: int, session: Session = SESSION, user: User = Depends(get_current_user)
) -> Terrain:
    terrain = terrains_service.obtenir_terrain(session, terrain_id)
    if not permissions.peut_editer_terrain(session, terrain, user):
        raise HTTPException(status_code=403, detail="Seul le propriétaire du territoire y intègre des terrains")
    return terrain


@router.get("/terrains/{terrain_id}/terrains-candidats", response_model=list[TerrainCandidatOut])
def lister_candidats(
    session: Session = SESSION,
    user: User = Depends(get_current_user),
    territoire: Terrain = Depends(territoire_editable),
):
    """Terrains intégrés au territoire, et ceux situés dans ses limites."""
    return service.candidats(session, territoire, user)


@router.post("/terrains/{terrain_id}/terrains-integres", response_model=list[TerrainCandidatOut])
def integrer_terrains(
    data: IntegrationRequest,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
    territoire: Terrain = Depends(territoire_editable),
):
    service.integrer(session, territoire, data.terrain_ids, user)
    return service.candidats(session, territoire, user)


@router.delete("/terrains/{terrain_id}/terrains-integres/{terrain_integre_id}", status_code=204)
def retirer_terrain(
    terrain_id: int,
    terrain_integre_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
):
    """Par le propriétaire du territoire, ou par celui du terrain, qui reprend le sien."""
    territoire = terrains_service.obtenir_terrain(session, terrain_id)
    terrain = terrains_service.obtenir_terrain(session, terrain_integre_id)
    if not any(permissions.peut_editer_terrain(session, t, user) for t in (territoire, terrain)):
        raise HTTPException(status_code=403, detail="Seuls les propriétaires du territoire ou du terrain le retirent")
    service.retirer(session, territoire, terrain_integre_id)


@router.get("/terrains/{terrain_id}/territoires", response_model=list[TerritoireDuTerrainOut])
def territoires_du_terrain(
    session: Session = SESSION,
    user: User = Depends(get_current_user),
    terrain: Terrain = Depends(terrain_lisible),
):
    return service.territoires_du_terrain(session, terrain, user)


@router.get("/terrains/{terrain_id}/elements-associes", response_model=list[ElementOut])
def elements_associes(
    session: Session = SESSION,
    user: User = Depends(get_current_user),
    terrain: Terrain = Depends(terrain_lisible),
):
    """Éléments d'autres cartes, en lecture seule (ids négatifs) : sur un terrain, ceux
    de ses territoires ; sur un territoire, les interfaces de ses terrains."""
    return service.elements_associes(session, terrain, user)


@router.post("/scenarios/{scenario_id}/ombres", response_model=OmbresOut)
def calculer_ombres(
    data: OmbresRequest,
    session: Session = SESSION,
    scenario: Scenario = Depends(exiger_editeur_scenario),
):
    """Pose les ombres portées par le relief et les grands bâtiments."""
    return ombres.calculer(session, scenario, data.saison, data.part_jour_pct)
