"""Port de caractérisation pédologique d'un lieu (Unité Typologique de Sol),
indépendamment du fournisseur (RRP / Gis Sol, analyse de sol, mock…)."""

from abc import ABC, abstractmethod

from ..schemas.pedologie import PedologieOut


class PedologiePort(ABC):
    # Un fournisseur nommé refait les estimations gardées d'un autre.
    fournisseur = ""

    @abstractmethod
    async def caracteriser(self, lat: float, lon: float, altitude_m: float | None) -> PedologieOut: ...
