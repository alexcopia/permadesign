from abc import ABC, abstractmethod


class LivraisonErpPort(ABC):
    """Livraison de versions à l'ERP (spec 10.3). L'ERP est maître du
    processus : il fournit les étapes, PermaDesign ne les interprète pas."""

    @abstractmethod
    def etapes(self, terrain: dict) -> list[dict]:
        """-> [{id, libelle}] étapes proposées par l'ERP pour ce projet."""

    @abstractmethod
    def livrer(self, livrable: dict) -> dict:
        """Publie un livrable (immuable côté ERP). `livrable["implantations"]` : les
        guildes dessinées, que l'ERP crée dans PermaGuild si elles n'y sont pas encore.
        -> {livrable_id, etape_id, etape_libelle, indice, references: {element_id: reference_externe}}
        (références nouvelles : premier passage, ou objet recréé)."""
