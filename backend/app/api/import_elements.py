from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_session
from ..dependencies import exiger_editeur_scenario, get_import_permaguild_port
from ..ports.import_permaguild import PermaguildImportPort
from ..schemas.imports import ImportRequest, ImportResultat
from ..services import import_elements as service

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
    dependencies=[Depends(exiger_editeur_scenario)],
)
def importer_depuis_permaguild(
    scenario_id: int,
    session: Session = Depends(get_session),
    port: PermaguildImportPort = Depends(get_import_permaguild_port),
) -> ImportResultat:
    """Importe des éléments depuis une application de type PermaGuild (adaptateur)."""
    requete = port.recuperer(scenario_id)
    return service.importer(session, scenario_id, requete)
