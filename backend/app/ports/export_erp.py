from abc import ABC, abstractmethod


class ExportErpPort(ABC):
    """Export à sens unique PermaDesign -> ERP (spec 10.3)."""

    @abstractmethod
    def exporter(
        self, creations: list[dict], mises_a_jour: list[dict], archivages: list[str]
    ) -> dict[int, str]:
        """-> {element_id: reference_externe attribuée par l'ERP}"""
