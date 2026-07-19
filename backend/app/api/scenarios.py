from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_session
from ..schemas.scenario import DupliquerRequest, ScenarioCreate, ScenarioDetailOut, ScenarioOut
from ..services import elements as elements_service
from ..services import flux as flux_service
from ..services import perspectives as perspectives_service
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
    scenario = service.obtenir_scenario(session, scenario_id)
    taille = scenario.terrain.taille_cellule_m
    return {
        "id": scenario.id,
        "terrain_id": scenario.terrain_id,
        "nom": scenario.nom,
        "modele_evaluation": scenario.modele_evaluation,
        "version_evaluation": scenario.version_evaluation,
        "elements": [
            elements_service.serialiser(e) for e in service.elements_du_scenario(session, scenario)
        ],
        "flux": [flux_service.serialiser(session, f, taille) for f in scenario.flux],
        "perspectives": [
            perspectives_service.serialiser(session, p) for p in scenario.perspectives
        ],
        "annotations": scenario.annotations,
        "nb_signalements_en_attente": service.nb_signalements_en_attente(session, scenario_id),
    }


@router.post("/scenarios/{scenario_id}/dupliquer", response_model=ScenarioOut, status_code=201)
def dupliquer_scenario(
    scenario_id: int, data: DupliquerRequest, session: Session = Depends(get_session)
):
    return service.dupliquer_scenario(session, scenario_id, data.nom)
