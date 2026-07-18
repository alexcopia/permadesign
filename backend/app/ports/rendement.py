from abc import ABC, abstractmethod


class RendementPort(ABC):
    """Module d'estimation de rendement, porté par l'ERP (spec 11.4). Chaque
    paramètre peut être fourni explicitement ou déduit via un identifiant de
    projet ; la réponse trace les paramètres réellement pris en compte."""

    @abstractmethod
    async def estimer(self, parametres: dict, projet_id_reference: str | None) -> dict:
        """-> {valeur, unite, parametres_utilises}"""
