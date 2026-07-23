from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_session
from ..dependencies import exiger_editeur_scenario, exiger_editeur_via_flux
from ..schemas.flux import FluxCreate, FluxOut, FluxRestore, FluxUpdate
from ..services import flux as service
from ..services.scenarios import obtenir_scenario

router = APIRouter(tags=["flux"])


def _serialiser(session: Session, flux) -> dict:
    scenario = obtenir_scenario(session, flux.scenario_id)
    return service.serialiser(session, flux, scenario.terrain.taille_cellule_m)


@router.post(
    "/scenarios/{scenario_id}/flux",
    response_model=FluxOut,
    status_code=201,
    dependencies=[Depends(exiger_editeur_scenario)],
)
def creer_flux(scenario_id: int, data: FluxCreate, session: Session = Depends(get_session)):
    return _serialiser(session, service.creer_flux(session, scenario_id, data))


@router.post(
    "/scenarios/{scenario_id}/flux/restore",
    response_model=FluxOut,
    status_code=201,
    dependencies=[Depends(exiger_editeur_scenario)],
)
def restaurer_flux(scenario_id: int, data: FluxRestore, session: Session = Depends(get_session)):
    return _serialiser(session, service.restaurer_flux(session, scenario_id, data))


@router.put(
    "/flux/{flux_id}", response_model=FluxOut, dependencies=[Depends(exiger_editeur_via_flux)]
)
def modifier_flux(flux_id: int, data: FluxUpdate, session: Session = Depends(get_session)):
    return _serialiser(session, service.modifier_flux(session, flux_id, data))


@router.delete(
    "/flux/{flux_id}", status_code=204, dependencies=[Depends(exiger_editeur_via_flux)]
)
def supprimer_flux(flux_id: int, session: Session = Depends(get_session)):
    service.supprimer_flux(session, flux_id)
