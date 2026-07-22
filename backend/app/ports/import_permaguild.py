from abc import ABC, abstractmethod

from ..schemas.imports import ImportRequest


class PermaguildImportPort(ABC):
    """Import d'éléments depuis une application de type PermaGuild.

    L'adaptateur récupère les objets (guildes, plantes, ouvrages…) de
    l'application externe et les normalise en `ImportRequest`, réutilisant
    ensuite le même pipeline d'import que les fichiers."""

    @abstractmethod
    def recuperer(self, scenario_id: int) -> ImportRequest: ...
