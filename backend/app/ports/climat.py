"""Port de caractérisation climatique d'un lieu (zone, rusticité, normales),
indépendamment du fournisseur (Météo-France, WorldClim, mock…)."""

from abc import ABC, abstractmethod

from ..schemas.climat import ClimatOut


class ClimatPort(ABC):
    @abstractmethod
    async def caracteriser(self, lat: float, lon: float, altitude_m: float | None) -> ClimatOut: ...
