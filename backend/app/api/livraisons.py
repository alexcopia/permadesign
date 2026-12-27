from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import SESSION
from ..dependencies import (
    exiger_compte_erp,
    exiger_lecture_scenario,
    exiger_role_editeur_scenario,
    get_current_user,
    get_livraison_erp_port,
    get_ressources_erp_port,
)
from ..models import Scenario, User
from ..ports.livraison_erp import LivraisonErpPort
from ..ports.ressources_erp import RessourcesErpPort
from ..schemas.scenario import (
    DetailRessourceOut,
    EtapeOut,
    LivraisonCreate,
    LivraisonResultatOut,
    RessourcesScenarioOut,
)
from ..services import livraison as service
from ..services import ressources as ressources_service
from .scenarios import _version_out

router = APIRouter(tags=["erp"])


@router.get(
    "/scenarios/{scenario_id}/livraisons/etapes",
    response_model=list[EtapeOut],
    dependencies=[Depends(exiger_compte_erp)],
)
def etapes(
    session: Session = SESSION,
    scenario: Scenario = Depends(exiger_lecture_scenario),
    port: LivraisonErpPort = Depends(get_livraison_erp_port),
):
    """Étapes proposées par l'ERP pour ce projet (maître du processus)."""
    return service.etapes(session, scenario.id, port)


@router.post(
    "/scenarios/{scenario_id}/livraisons",
    response_model=LivraisonResultatOut,
    status_code=201,
    dependencies=[Depends(exiger_role_editeur_scenario), Depends(exiger_compte_erp)],
)
def livrer(
    scenario_id: int,
    data: LivraisonCreate,
    session: Session = SESSION,
    port: LivraisonErpPort = Depends(get_livraison_erp_port),
    user: User = Depends(get_current_user),
):
    """Livre une version à l'ERP (l'état actuel par défaut)."""
    version, version_creee = service.preparer(
        session, scenario_id, port, data.etape_id, data.version_id, user.id
    )
    livrable = service.livrable(session, version, data.etape_id)
    # L'ERP est lent à répondre : ne pas garder le verrou d'écriture de SQLite.
    session.commit()
    resultat = service.enregistrer(session, version, port.livrer(livrable), user.id)
    resultat["version_creee"] = version_creee
    version = _version_out(resultat["version"])
    livraison = next(l for l in version["livraisons"] if l["id"] == resultat["livraison"].id)
    return {**resultat, "version": version, "livraison": livraison}


# --- Informations complémentaires de l'ERP (spec 10.5) -------------------------


@router.get("/scenarios/{scenario_id}/ressources-liees", response_model=RessourcesScenarioOut)
def ressources_liees(
    rafraichir: bool = False,
    session: Session = SESSION,
    scenario: Scenario = Depends(exiger_lecture_scenario),
    port: RessourcesErpPort = Depends(get_ressources_erp_port),
):
    """Résumé des ressources liées aux éléments (cache rafraîchi s'il date ;
    `rafraichir` force l'appel à l'ERP)."""
    return ressources_service.ressources_du_scenario(session, scenario, port, forcer=rafraichir)


@router.get(
    "/scenarios/{scenario_id}/ressources-liees/detail", response_model=DetailRessourceOut
)
def detail_ressource(
    ressource_id: str,
    session: Session = SESSION,
    scenario: Scenario = Depends(exiger_lecture_scenario),
    port: RessourcesErpPort = Depends(get_ressources_erp_port),
):
    """Détail d'une ressource, demandé à l'ERP (jamais stocké)."""
    return ressources_service.detail(session, scenario, ressource_id, port)
