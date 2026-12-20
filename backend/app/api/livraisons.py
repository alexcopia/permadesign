from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_session
from ..dependencies import (
    exiger_lecture_scenario,
    exiger_role_editeur_scenario,
    get_current_user,
    get_livraison_erp_port,
)
from ..models import Scenario, User
from ..ports.livraison_erp import LivraisonErpPort
from ..schemas.scenario import EtapeOut, LivraisonCreate, LivraisonResultatOut
from ..services import livraison as service
from .scenarios import _version_out

router = APIRouter(tags=["livraisons"])


@router.get("/scenarios/{scenario_id}/livraisons/etapes", response_model=list[EtapeOut])
def etapes(
    session: Session = Depends(get_session),
    scenario: Scenario = Depends(exiger_lecture_scenario),
    port: LivraisonErpPort = Depends(get_livraison_erp_port),
):
    """Étapes proposées par l'ERP pour ce projet (maître du processus)."""
    return service.etapes(session, scenario.id, port)


@router.post(
    "/scenarios/{scenario_id}/livraisons",
    response_model=LivraisonResultatOut,
    status_code=201,
    dependencies=[Depends(exiger_role_editeur_scenario)],
)
def livrer(
    scenario_id: int,
    data: LivraisonCreate,
    session: Session = Depends(get_session),
    port: LivraisonErpPort = Depends(get_livraison_erp_port),
    user: User = Depends(get_current_user),
):
    """Livre une version à l'ERP (l'état actuel par défaut)."""
    resultat = service.livrer(session, scenario_id, port, data.etape_id, data.version_id, user.id)
    version = _version_out(resultat["version"])
    livraison = next(l for l in version["livraisons"] if l["id"] == resultat["livraison"].id)
    return {**resultat, "version": version, "livraison": livraison}
