from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_session
from ..dependencies import exiger_role_editeur_scenario, get_export_erp_port
from ..ports.export_erp import ExportErpPort
from ..schemas.export import ExportErpOut, PointDeControleOut
from ..services import snapshots as service

router = APIRouter(tags=["export"])


@router.post(
    "/scenarios/{scenario_id}/points-de-controle",
    response_model=PointDeControleOut,
    dependencies=[Depends(exiger_role_editeur_scenario)],
)
def creer_point_de_controle(scenario_id: int, session: Session = Depends(get_session)):
    return service.creer_point_de_controle(session, scenario_id)


@router.post(
    "/scenarios/{scenario_id}/export-erp",
    response_model=ExportErpOut,
    dependencies=[Depends(exiger_role_editeur_scenario)],
)
def exporter_vers_erp(
    scenario_id: int,
    session: Session = Depends(get_session),
    port: ExportErpPort = Depends(get_export_erp_port),
):
    return service.exporter_vers_erp(session, scenario_id, port)
