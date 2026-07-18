from abc import ABC, abstractmethod


class ReferentielGuildesPort(ABC):
    """Référentiel de guildes externe (spec 11) : filtre les guildes compatibles
    par zone permacole selon des contraintes pédoclimatiques."""

    @abstractmethod
    async def rechercher(self, zone_permacole: float | None) -> list[dict]: ...
