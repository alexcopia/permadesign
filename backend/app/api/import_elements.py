from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy.orm import Session

from ..db import get_session
from ..dependencies import (
    exiger_editeur_scenario,
    exiger_proprietaire_scenario,
    exiger_role_editeur_scenario,
    get_current_user,
    get_import_permaguild_port,
)
from ..models import Scenario, User
from ..ports.import_permaguild import PermaguildImportPort
from ..schemas.imports import ImportRequest, ImportResultat
from ..schemas.integration import JetonIntegrationCree, JetonIntegrationCreate, JetonIntegrationOut
from ..services import import_elements as service
from ..services import integrations

router = APIRouter(tags=["import"])


@router.post(
    "/scenarios/{scenario_id}/elements/import",
    response_model=ImportResultat,
    dependencies=[Depends(exiger_editeur_scenario)],
)
def importer_elements(
    scenario_id: int, data: ImportRequest, session: Session = Depends(get_session)
) -> ImportResultat:
    """Importe en masse des éléments depuis des coordonnées (GPS ou grille)."""
    return service.importer(session, scenario_id, data)


@router.post(
    "/scenarios/{scenario_id}/elements/import-permaguild",
    response_model=ImportResultat,
    dependencies=[Depends(exiger_role_editeur_scenario)],
)
def importer_depuis_permaguild(
    scenario_id: int,
    session: Session = Depends(get_session),
    port: PermaguildImportPort = Depends(get_import_permaguild_port),
) -> ImportResultat:
    """Synchronise les guildes implantées suivies dans PermaGuild (adaptateur).
    Mise à jour externe : appliquée sans verrou d'édition, même si un designer
    a la main (il en est notifié)."""
    requete = port.recuperer(scenario_id)
    return integrations.appliquer_maj_externe(session, scenario_id, requete)


# --- Intégrations externes (jetons d'application) ------------------------------


@router.post(
    "/scenarios/{scenario_id}/integrations", response_model=JetonIntegrationCree, status_code=201
)
def creer_jeton_integration(
    data: JetonIntegrationCreate,
    scenario: Scenario = Depends(exiger_proprietaire_scenario),
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    """Jeton permettant à une application externe de synchroniser ce scénario
    (propriétaire seul). Le jeton en clair n'est renvoyé qu'ici."""
    enregistrement, jeton = integrations.creer_jeton(session, scenario, data.nom, user.id)
    return {**JetonIntegrationOut.model_validate(enregistrement).model_dump(), "jeton": jeton}


@router.get("/scenarios/{scenario_id}/integrations", response_model=list[JetonIntegrationOut])
def lister_jetons_integration(
    scenario: Scenario = Depends(exiger_proprietaire_scenario),
    session: Session = Depends(get_session),
):
    return integrations.lister_jetons(session, scenario.id)


@router.delete("/scenarios/{scenario_id}/integrations/{jeton_id}", status_code=204)
def revoquer_jeton_integration(
    jeton_id: int,
    scenario: Scenario = Depends(exiger_proprietaire_scenario),
    session: Session = Depends(get_session),
):
    integrations.revoquer_jeton(session, scenario.id, jeton_id)


# Routeur sans authentification utilisateur : le jeton d'intégration fait foi.
router_integrations = APIRouter(tags=["integrations"])


@router_integrations.post("/integrations/import", response_model=ImportResultat)
def importer_par_integration(
    data: ImportRequest,
    x_jeton_integration: str = Header(..., description="Jeton d'intégration du scénario"),
    session: Session = Depends(get_session),
) -> ImportResultat:
    """Point d'entrée des applications externes (ex. PermaGuild) : import
    idempotent (`source` + `id_source` obligatoires pour ne pas dupliquer)
    dans le scénario du jeton. Appliqué sans verrou d'édition."""
    jeton = integrations.authentifier(session, x_jeton_integration)
    if jeton is None:
        raise HTTPException(status_code=401, detail="Jeton d'intégration invalide ou révoqué")
    return integrations.appliquer_maj_externe(session, jeton.scenario_id, data)
