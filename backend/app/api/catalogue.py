from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..db import SESSION
from ..dependencies import get_current_user, get_referentiel_guildes_port, voit_guildes_privees
from ..models import User
from ..ports.referentiel_guildes import ReferentielGuildesPort
from ..schemas.catalogue import CatalogueOut
from ..schemas.flux import TypeFluxOut
from ..schemas.referentiel import GuildeModeleOut
from ..services import catalogue as service
from ..services import flux as flux_service

router = APIRouter(tags=["catalogue"])


@router.get("/catalogue", response_model=CatalogueOut)
def obtenir_catalogue(session: Session = SESSION):
    categories, types = service.lister_catalogue(session)
    return {"categories": categories, "types": types}


@router.get("/types-flux", response_model=list[TypeFluxOut])
def lister_types_flux(session: Session = SESSION):
    return flux_service.lister_types_flux(session)


@router.get("/referentiel/guildes", response_model=list[GuildeModeleOut])
async def rechercher_guildes(
    zone: float | None = Query(default=None),
    port: ReferentielGuildesPort = Depends(get_referentiel_guildes_port),
    user: User = Depends(get_current_user),
):
    # Les guildes privées du compte relié ne sont montrées qu'à lui.
    return await port.rechercher(zone, publiques=not voit_guildes_privees(user))
