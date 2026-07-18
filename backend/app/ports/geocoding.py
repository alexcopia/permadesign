from abc import ABC, abstractmethod

from ..schemas.geocode import ResultatGeocodage


class GeocodingPort(ABC):
    @abstractmethod
    async def search(self, q: str) -> list[ResultatGeocodage]: ...
