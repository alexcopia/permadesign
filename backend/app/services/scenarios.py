from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Scenario
from ..schemas.scenario import ScenarioCreate
from .erreurs import IntrouvableError
from .terrains import obtenir_terrain


def creer_scenario(session: Session, terrain_id: int, data: ScenarioCreate) -> Scenario:
    obtenir_terrain(session, terrain_id)
    scenario = Scenario(terrain_id=terrain_id, nom=data.nom)
    session.add(scenario)
    session.flush()
    return scenario


def lister_scenarios(session: Session, terrain_id: int) -> list[Scenario]:
    obtenir_terrain(session, terrain_id)
    return list(
        session.scalars(
            select(Scenario).where(Scenario.terrain_id == terrain_id).order_by(Scenario.id)
        )
    )


def obtenir_scenario(session: Session, scenario_id: int) -> Scenario:
    scenario = session.get(Scenario, scenario_id)
    if scenario is None:
        raise IntrouvableError(f"Scénario {scenario_id} introuvable")
    return scenario
