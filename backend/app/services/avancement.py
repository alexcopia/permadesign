"""Avancement des calculs longs d'un scénario (tracé des baissières, modelé du
terrain), publié pendant qu'ils tournent pour que l'écran montre qu'ils avancent.

En mémoire du processus : perdu sans dommage au redémarrage ; avec plusieurs
processus, seul celui qui calcule connaîtrait l'avancement. Ne sert qu'à
l'affichage : aucun calcul n'en dépend.
"""

import threading
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass, replace

TRACE, TERRASSEMENT = "trace", "terrassement"


@dataclass(frozen=True)
class Avancement:
    etape: str
    fait: int = 0  # baissières tracées, ou ouvrages calculés
    total: int | None = None  # None : inconnu d'avance
    surface_m2: float | None = None  # des zones de baissières concernées


# Par scénario, les calculs en cours : deux requêtes peuvent calculer en même temps.
_en_cours: dict[int, dict[object, Avancement]] = {}
_mutex = threading.Lock()


@contextmanager
def suivre(
    scenario_id: int, etape: str, total: int | None = None, surface_m2: float | None = None
) -> Iterator[Callable[[int], None]]:
    """Publie un calcul le temps du bloc ; la fonction rendue dit où il en est."""
    cle = object()

    def publier(avancement: Avancement) -> None:
        with _mutex:
            _en_cours.setdefault(scenario_id, {})[cle] = avancement

    depart = Avancement(etape, 0, total, surface_m2)
    publier(depart)
    try:
        yield lambda fait: publier(replace(depart, fait=fait))
    finally:
        with _mutex:
            _en_cours[scenario_id].pop(cle)
            if not _en_cours[scenario_id]:
                del _en_cours[scenario_id]


def en_cours(scenario_id: int) -> Avancement | None:
    """Le calcul en cours le plus avancé, s'il y en a un."""
    with _mutex:
        return max(_en_cours.get(scenario_id, {}).values(), key=lambda a: a.fait, default=None)
