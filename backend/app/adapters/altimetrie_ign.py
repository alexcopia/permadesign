"""Altimétrie IGN via le WMS raster de la Géoplateforme (format BIL float32).

LiDAR HD (MNT 50 cm) en priorité ; les cellules sans donnée (couverture LiDAR
encore partielle) sont complétées par le RGE ALTI (1 m, France entière). Les
grandes emprises sont découpées en tuiles.
"""

import httpx
import numpy as np

from ..ports.altimetrie import AltimetrieErreur, AltimetriePort, BboxWgs84, GrilleAltitudes

URL_WMS = "https://data.geopf.fr/wms-r/wms"
COUCHE_LIDAR_HD = "IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93"
COUCHE_RGE_ALTI = "ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES"
TAILLE_MAX_TUILE = 1024  # pixels par côté et par requête
SEUIL_SANS_DONNEE = -1000.0  # le service renvoie −99999 hors couverture
TIMEOUT_S = 30.0


class AltimetrieIgnAdapter(AltimetriePort):
    def __init__(self, transport: httpx.AsyncBaseTransport | None = None):
        # Transport injectable : les tests le remplacent par un httpx.MockTransport.
        self._transport = transport

    async def grille(self, bbox: BboxWgs84, largeur: int, hauteur: int) -> GrilleAltitudes:
        async with httpx.AsyncClient(transport=self._transport, timeout=TIMEOUT_S) as client:
            valeurs = await self._couche(client, COUCHE_LIDAR_HD, bbox, largeur, hauteur)
            manquantes = np.isnan(valeurs)
            if not manquantes.any():
                return GrilleAltitudes(valeurs, "lidar_hd")
            rge = await self._couche(client, COUCHE_RGE_ALTI, bbox, largeur, hauteur)
            if manquantes.all():
                return GrilleAltitudes(rge, "rge_alti")
            valeurs[manquantes] = rge[manquantes]
            return GrilleAltitudes(valeurs, "mixte")

    async def _couche(
        self, client: httpx.AsyncClient, couche: str, bbox: BboxWgs84, largeur: int, hauteur: int
    ) -> np.ndarray:
        resultat = np.empty((hauteur, largeur), dtype=np.float32)
        dlat = (bbox.lat_max - bbox.lat_min) / hauteur
        dlon = (bbox.lon_max - bbox.lon_min) / largeur
        # Tuiles alignées sur la grille de pixels demandée.
        for i0 in range(0, hauteur, TAILLE_MAX_TUILE):
            h = min(TAILLE_MAX_TUILE, hauteur - i0)
            for j0 in range(0, largeur, TAILLE_MAX_TUILE):
                w = min(TAILLE_MAX_TUILE, largeur - j0)
                tuile = BboxWgs84(
                    lat_min=bbox.lat_max - (i0 + h) * dlat,
                    lon_min=bbox.lon_min + j0 * dlon,
                    lat_max=bbox.lat_max - i0 * dlat,
                    lon_max=bbox.lon_min + (j0 + w) * dlon,
                )
                resultat[i0 : i0 + h, j0 : j0 + w] = await self._get_map(client, couche, tuile, w, h)
        return resultat

    async def _get_map(
        self, client: httpx.AsyncClient, couche: str, bbox: BboxWgs84, largeur: int, hauteur: int
    ) -> np.ndarray:
        params = {
            "SERVICE": "WMS",
            "VERSION": "1.3.0",
            "REQUEST": "GetMap",
            "LAYERS": couche,
            "STYLES": "",
            "CRS": "EPSG:4326",  # WMS 1.3.0 : ordre des axes lat, lon
            "BBOX": f"{bbox.lat_min},{bbox.lon_min},{bbox.lat_max},{bbox.lon_max}",
            "WIDTH": largeur,
            "HEIGHT": hauteur,
            "FORMAT": "image/x-bil;bits=32",
        }
        try:
            reponse = await client.get(URL_WMS, params=params)
        except httpx.HTTPError as exc:
            raise AltimetrieErreur(f"Service d'altimétrie IGN injoignable : {exc}") from exc
        attendu = largeur * hauteur * 4
        if reponse.status_code != 200 or len(reponse.content) != attendu:
            # Exception WMS (XML) ou réponse tronquée.
            raise AltimetrieErreur(
                f"Réponse inattendue du WMS IGN ({reponse.status_code}, "
                f"{len(reponse.content)} octets au lieu de {attendu}) : {reponse.text[:200]}"
            )
        valeurs = np.frombuffer(reponse.content, dtype="<f4").reshape(hauteur, largeur).copy()
        valeurs[valeurs < SEUIL_SANS_DONNEE] = np.nan
        return valeurs
