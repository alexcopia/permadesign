"""Altimétrie simulée : relief analytique déterministe (ondulations douces autour
de 40 m), fonction de la position absolue — deux requêtes qui se recouvrent
donnent les mêmes altitudes. Pour les tests et le travail hors ligne."""

import numpy as np

from ..ports.altimetrie import AltimetriePort, BboxWgs84, GrilleAltitudes
from ..services.reperes import M_PAR_DEG_LAT, m_par_deg_lon


def altitude_mock(lat: np.ndarray, lon: np.ndarray) -> np.ndarray:
    # Coordonnées métriques absolues (équirectangulaire), puis relief lissé.
    x = lon * m_par_deg_lon(47.0)
    y = lat * M_PAR_DEG_LAT
    return 40.0 + 4.0 * np.sin(x / 35.0) * np.cos(y / 45.0) + 2.0 * np.sin(y / 80.0)


class AltimetrieMock(AltimetriePort):
    async def grille(self, bbox: BboxWgs84, largeur: int, hauteur: int) -> GrilleAltitudes:
        dlat = (bbox.lat_max - bbox.lat_min) / hauteur
        dlon = (bbox.lon_max - bbox.lon_min) / largeur
        lats = bbox.lat_max - (np.arange(hauteur) + 0.5) * dlat
        lons = bbox.lon_min + (np.arange(largeur) + 0.5) * dlon
        lon2, lat2 = np.meshgrid(lons, lats)
        return GrilleAltitudes(altitude_mock(lat2, lon2).astype(np.float32), "mock")
