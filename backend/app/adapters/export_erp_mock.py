"""Mock de l'export ERP : attribue des références d'objets ERP factices."""

import itertools

from ..ports.export_erp import ExportErpPort


class ExportErpMock(ExportErpPort):
    def __init__(self) -> None:
        self._compteur = itertools.count(1)

    def exporter(
        self, creations: list[dict], mises_a_jour: list[dict], archivages: list[str]
    ) -> dict[int, str]:
        references: dict[int, str] = {}
        for element in creations:
            references[element["id"]] = (
                f"ERP-{element['categorie_erp']}-{next(self._compteur):06d}"
            )
        # Les mises à jour conservent leur référence si elles en ont déjà une.
        for element in mises_a_jour:
            if not element.get("reference_externe"):
                references[element["id"]] = (
                    f"ERP-{element['categorie_erp']}-{next(self._compteur):06d}"
                )
        return references
