"""Port de fourniture d'altimétrie (spec §2) : grille d'altitudes sur une emprise
WGS84, indépendamment du fournisseur (IGN Géoplateforme, mock…)."""

from abc import ABC, abstractmethod
from dataclasses import dataclass

import numpy as np


class AltimetrieErreur(Exception):
    """Fournisseur d'altimétrie indisponible ou sans donnée sur l'emprise."""


@dataclass(frozen=True)
class BboxWgs84:
    lat_min: float
    lon_min: float
    lat_max: float
    lon_max: float


@dataclass
class GrilleAltitudes:
    """Altitudes (m) d'une grille régulière en lat/lon couvrant la bbox demandée.

    `valeurs` : tableau float32 (hauteur, largeur), ligne 0 au nord, colonne 0 à
    l'ouest ; la cellule (i, j) a pour centre
    lat = lat_max − (i + ½)·Δlat, lon = lon_min + (j + ½)·Δlon.
    NaN = pas de donnée. `source` : jeu de données effectivement utilisé.
    """

    valeurs: np.ndarray
    source: str


class AltimetriePort(ABC):
    @abstractmethod
    async def grille(self, bbox: BboxWgs84, largeur: int, hauteur: int) -> GrilleAltitudes: ...
