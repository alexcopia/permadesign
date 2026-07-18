from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..db import get_session
from ..dependencies import get_referentiel_guildes_port
from ..ports.referentiel_guildes import ReferentielGuildesPort
from ..schemas.catalogue import CatalogueOut
from ..schemas.flux import TypeFluxOut
from ..schemas.referentiel import GuildeModeleOut
from ..services import catalogue as service
from ..services import flux as flux_service

router = APIRouter(tags=["catalogue"])


@router.get("/catalogue", response_model=CatalogueOut)
def obtenir_catalogue(session: Session = Depends(get_session)):
    categories, types = service.lister_catalogue(session)
    return {"categories": categories, "types": types}


@router.get("/types-flux", response_model=list[TypeFluxOut])
def lister_types_flux(session: Session = Depends(get_session)):
    return flux_service.lister_types_flux(session)


@router.get("/referentiel/guildes", response_model=list[GuildeModeleOut])
async def rechercher_guildes(
    zone: float | None = Query(default=None),
    port: ReferentielGuildesPort = Depends(get_referentiel_guildes_port),
):
    return await port.rechercher(zone)
