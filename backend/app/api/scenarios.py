from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_session
from ..schemas.scenario import ScenarioCreate, ScenarioDetailOut, ScenarioOut
from ..services import scenarios as service

router = APIRouter(tags=["scenarios"])


@router.post("/terrains/{terrain_id}/scenarios", response_model=ScenarioOut, status_code=201)
def creer_scenario(terrain_id: int, data: ScenarioCreate, session: Session = Depends(get_session)):
    return service.creer_scenario(session, terrain_id, data)


@router.get("/terrains/{terrain_id}/scenarios", response_model=list[ScenarioOut])
def lister_scenarios(terrain_id: int, session: Session = Depends(get_session)):
    return service.lister_scenarios(session, terrain_id)


@router.get("/scenarios/{scenario_id}", response_model=ScenarioDetailOut)
def obtenir_scenario(scenario_id: int, session: Session = Depends(get_session)):
    return service.obtenir_scenario(session, scenario_id)
