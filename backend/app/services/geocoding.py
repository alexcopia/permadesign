from ..ports.geocoding import GeocodingPort
from ..schemas.geocode import ResultatGeocodage


async def rechercher_lieu(port: GeocodingPort, q: str) -> list[ResultatGeocodage]:
    return await port.search(q)
