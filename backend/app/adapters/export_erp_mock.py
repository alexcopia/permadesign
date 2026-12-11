"""Mock de l'export ERP : attribue des références d'objets ERP factices, typées
« type_objet:id » comme les identifiants de l'écosystème (cf. 03_ERP_guild_API :
une guilde exportée devient une GuildImplantation)."""

import itertools

from ..ports.export_erp import ExportErpPort

# Catégorie ERP de l'élément → type d'objet ERP.
TYPES_OBJET_ERP = {
    "GLD": "guild_implantation",
    "WRK": "work",
    "CMP": "component",
    "ELT": "element",
    "GNR": "generic",
}


class ExportErpMock(ExportErpPort):
    def __init__(self) -> None:
        # Au-delà des identifiants du mock PermaGuild (101…) : pas de collision.
        self._compteur = itertools.count(1001)

    def _reference(self, element: dict) -> str:
        type_objet = TYPES_OBJET_ERP.get(element["categorie_erp"], "object")
        return f"{type_objet}:{next(self._compteur)}"

    def exporter(
        self, creations: list[dict], mises_a_jour: list[dict], archivages: list[str]
    ) -> dict[int, str]:
        references: dict[int, str] = {}
        for element in creations:
            # Un élément déjà lié (ex. guilde implantée importée) garde son objet.
            if not element.get("reference_externe"):
                references[element["id"]] = self._reference(element)
        # Les mises à jour conservent leur référence si elles en ont déjà une.
        for element in mises_a_jour:
            if not element.get("reference_externe"):
                references[element["id"]] = self._reference(element)
        return references
