from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_session
from ..dependencies import exiger_role_editeur_scenario, get_current_user, get_export_erp_port
from ..models import User
from ..ports.export_erp import ExportErpPort
from ..schemas.export import ExportErpOut
from ..services import export_erp as service
from .scenarios import _version_out

router = APIRouter(tags=["export"])


@router.post(
    "/scenarios/{scenario_id}/export-erp",
    response_model=ExportErpOut,
    dependencies=[Depends(exiger_role_editeur_scenario)],
)
def exporter_vers_erp(
    scenario_id: int,
    session: Session = Depends(get_session),
    port: ExportErpPort = Depends(get_export_erp_port),
    user: User = Depends(get_current_user),
):
    resultat = service.exporter_vers_erp(session, scenario_id, port, auteur_id=user.id)
    return {**resultat, "version": _version_out(resultat["version"])}
