from abc import ABC, abstractmethod


class EvaluationServicePort(ABC):
    """Moteur d'évaluation externe (spec 11) : indicateurs légers en debounce,
    notation permacole complète sur déclenchement explicite. Le payload porte
    toujours le couple modele/version au contrat."""

    @abstractmethod
    async def get_indicateurs(self, payload: dict) -> dict: ...

    @abstractmethod
    async def get_notation(self, payload: dict) -> dict: ...
