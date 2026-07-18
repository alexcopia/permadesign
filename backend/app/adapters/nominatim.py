import asyncio
import time

import httpx

from ..ports.geocoding import GeocodingPort
from ..schemas.geocode import ResultatGeocodage

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
USER_AGENT = "PermaDesign-Prototype/0.1 (prototype local)"
MIN_INTERVAL_S = 1.0  # politique d'usage Nominatim : 1 requête/seconde maximum


class NominatimGeocodingAdapter(GeocodingPort):
    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self._last_call = 0.0

    async def search(self, q: str) -> list[ResultatGeocodage]:
        async with self._lock:
            wait = self._last_call + MIN_INTERVAL_S - time.monotonic()
            if wait > 0:
                await asyncio.sleep(wait)
            self._last_call = time.monotonic()

        async with httpx.AsyncClient(headers={"User-Agent": USER_AGENT}, timeout=10) as client:
            response = await client.get(
                NOMINATIM_URL, params={"q": q, "format": "jsonv2", "limit": 8}
            )
            response.raise_for_status()

        return [
            ResultatGeocodage(
                nom=item["display_name"], lat=float(item["lat"]), lon=float(item["lon"])
            )
            for item in response.json()
        ]
