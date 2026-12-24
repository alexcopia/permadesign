"""Port de caractérisation climatique d'un lieu (zone, rusticité, normales),
indépendamment du fournisseur (Météo-France, WorldClim, mock…)."""

from abc import ABC, abstractmethod

from ..schemas.climat import ClimatOut


class ClimatPort(ABC):
    # Un fournisseur nommé refait les estimations gardées d'un autre.
    fournisseur = ""

    @abstractmethod
    async def caracteriser(self, lat: float, lon: float, altitude_m: float | None) -> ClimatOut: ...
