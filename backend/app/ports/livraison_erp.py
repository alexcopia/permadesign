from abc import ABC, abstractmethod


class LivraisonErpPort(ABC):
    """Export de versions vers l'ERP (spec 10.3). `designer` : adresse de qui exporte.
    L'ERP décide des habitats qui lui sont ouverts, puis de la suite (affichage au
    client, projet, étape) : PermaDesign n'en sait rien."""

    @abstractmethod
    def habitats(self, designer: str) -> list[dict]:
        """-> [{id, libelle}] habitats où ce designer peut exporter."""

    @abstractmethod
    def livrer(self, livrable: dict, designer: str) -> dict:
        """Publie un livrable (immuable côté ERP). `livrable["implantations"]` : les
        guildes dessinées, que l'ERP crée dans PermaGuild si elles n'y sont pas encore.
        `livrable["lien"]` : chemin relatif qui ouvre cette version en lecture.
        -> {livrable_id, habitat_id, habitat_libelle, indice, references: {element_id: reference_externe}}
        (références nouvelles : premier passage, ou objet recréé)."""
