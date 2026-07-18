from fastapi import APIRouter, Depends, Query

from ..dependencies import get_geocoding_port
from ..ports.geocoding import GeocodingPort
from ..schemas.geocode import ResultatGeocodage
from ..services import geocoding as service

router = APIRouter(tags=["geocode"])


@router.get("/geocode", response_model=list[ResultatGeocodage])
async def geocoder(
    q: str = Query(min_length=1), port: GeocodingPort = Depends(get_geocoding_port)
):
    return await service.rechercher_lieu(port, q)
