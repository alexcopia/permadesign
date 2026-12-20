from abc import ABC, abstractmethod


class ErpIndisponible(Exception):
    """ERP injoignable : PermaDesign continue sur son cache (spec 10.5)."""


class RessourcesErpPort(ABC):
    """Ressources que l'ERP rattache aux éléments livrés (spec 10.5) :
    implantation réelle, entretiens, produit, plans, maquette IFC / SketchUp,
    travaux, avancement de réalisation… L'ERP résout les liens d'ouverture :
    PermaDesign ne connaît pas les outils."""

    @abstractmethod
    def ressources(self, references: list[str]) -> dict[str, list[dict]]:
        """-> {reference_externe: [{id, nature, libelle, application, lien, etat}]}
        (résumé, mis en cache par PermaDesign). Lève ErpIndisponible."""

    @abstractmethod
    def detail(self, reference: str, ressource_id: str) -> dict:
        """-> {**ressource, details: [{libelle, valeur}]} (à la demande, jamais
        stocké). Lève ErpIndisponible."""
