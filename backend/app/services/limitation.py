"""Limitation des tentatives de connexion (force brute), par fenêtre glissante.

En mémoire du processus : suffisant pour un serveur unique ; avec plusieurs
processus, chacun a son propre compte (à déplacer alors dans un stockage
partagé). Chaque tentative est comptée AVANT la vérification du mot de passe,
pour que des requêtes simultanées ne passent pas toutes entre les mailles.
"""

import math
import threading
import time
from collections import deque
from collections.abc import Callable

from ..config import CONNEXION_FENETRE_S, CONNEXION_MAX_PAR_ADRESSE, CONNEXION_MAX_PAR_COMPTE

# Au-delà, les clés sans tentative récente sont purgées (mémoire bornée).
CLES_MAX = 10_000


class TropDeTentatives(Exception):
    def __init__(self, attente_s: int):
        super().__init__("Trop de tentatives de connexion ; réessayez plus tard")
        self.attente_s = attente_s


class LimiteurConnexion:
    def __init__(self, horloge: Callable[[], float] = time.monotonic):
        self._horloge = horloge
        self._tentatives: dict[tuple[str, ...], deque[float]] = {}
        self._mutex = threading.Lock()

    @staticmethod
    def _cles(adresse: str, email: str) -> tuple[tuple[str, ...], tuple[str, ...]]:
        return (adresse, email.lower()), (adresse,)

    def _recentes(self, cle: tuple[str, ...], maintenant: float) -> deque[float]:
        tentatives = self._tentatives.setdefault(cle, deque())
        while tentatives and tentatives[0] <= maintenant - CONNEXION_FENETRE_S:
            tentatives.popleft()
        return tentatives

    def tenter(self, adresse: str, email: str) -> None:
        """Compte une tentative ; lève TropDeTentatives si la limite est atteinte."""
        with self._mutex:
            maintenant = self._horloge()
            if len(self._tentatives) > CLES_MAX:
                for cle in list(self._tentatives):
                    if not self._recentes(cle, maintenant):
                        del self._tentatives[cle]
            compte, seule = (self._recentes(c, maintenant) for c in self._cles(adresse, email))
            for tentatives, maximum in (
                (compte, CONNEXION_MAX_PAR_COMPTE),
                (seule, CONNEXION_MAX_PAR_ADRESSE),
            ):
                if len(tentatives) >= maximum:
                    attente = tentatives[0] + CONNEXION_FENETRE_S - maintenant
                    raise TropDeTentatives(max(1, math.ceil(attente)))
            compte.append(maintenant)
            seule.append(maintenant)

    def reussir(self, adresse: str, email: str) -> None:
        """Connexion réussie : efface les échecs du compte, et cette tentative
        pour l'adresse (seuls les échecs doivent compter)."""
        with self._mutex:
            compte, seule = self._cles(adresse, email)
            self._tentatives.pop(compte, None)
            if self._tentatives.get(seule):
                self._tentatives[seule].pop()

    def reinitialiser(self) -> None:
        with self._mutex:
            self._tentatives.clear()


limiteur_connexion = LimiteurConnexion()
