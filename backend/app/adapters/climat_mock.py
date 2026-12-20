"""Climat estimé (mock) : grandes zones climatiques de la France métropolitaine
d'après la position et l'altitude, sinon une estimation grossière par latitude.
Valeurs indicatives, déterministes, sans appel réseau."""

from ..ports.climat import ClimatPort
from ..schemas.climat import ClimatOut

# Gradient thermique moyen : −0,6 °C par 100 m.
GRADIENT_C_PAR_M = 0.006

# zone → (Köppen, T moyenne au niveau de la mer °C, précipitations mm, jours de gel)
ZONES = {
    "Méditerranéen": ("Csa", 15.0, 650.0, 10),
    "Océanique franc": ("Cfb", 12.0, 950.0, 15),
    "Océanique aquitain": ("Cfb", 13.5, 900.0, 25),
    "Océanique altéré": ("Cfb", 11.8, 700.0, 35),
    "Semi-continental": ("Cfb", 10.8, 800.0, 70),
    "Montagnard": ("Dfb", 11.0, 1300.0, 120),
}


def _zone_france(lat: float, lon: float, altitude: float) -> str:
    if altitude >= 900:
        return "Montagnard"
    if (lat < 44.3 and lon > 3.0) or (lat < 43.2 and lon > 2.2) or (lon > 8.5 and lat < 43.1):
        return "Méditerranéen"
    if lon < -1.5 or (lat > 48.4 and lon < -0.8):
        return "Océanique franc"
    if lat < 45.8 and lon < 1.5:
        return "Océanique aquitain"
    if lon > 4.3 or (lat < 46.5 and lon > 3.2):
        return "Semi-continental"
    return "Océanique altéré"


def _en_france(lat: float, lon: float) -> bool:
    return 41.3 <= lat <= 51.2 and -5.3 <= lon <= 9.7


def _rusticite(t_min_hiver: float) -> str:
    """Zone USDA d'après la température minimale annuelle moyenne (°C)."""
    # Zone 1 = −51,1 °C ; pas de 5,56 °C par zone, demi-zones a/b.
    rang = (t_min_hiver + 51.1) / 5.556
    zone = max(1, min(13, int(rang) + 1))
    demi = "a" if (rang - int(rang)) < 0.5 else "b"
    return f"{zone}{demi}"


class ClimatMock(ClimatPort):
    async def caracteriser(self, lat: float, lon: float, altitude_m: float | None) -> ClimatOut:
        altitude = altitude_m or 0.0
        if _en_france(lat, lon):
            zone = _zone_france(lat, lon, altitude)
            koppen, t_mer, pluie, gel = ZONES[zone]
            t_moy = t_mer - GRADIENT_C_PAR_M * altitude
            # Minimum hivernal : plus froid à l'intérieur des terres et en altitude.
            ecart = {"Méditerranéen": 18, "Océanique franc": 17, "Océanique aquitain": 21}.get(zone, 24)
            t_min = t_moy - ecart
        else:
            # Hors métropole : estimation grossière par la latitude.
            a = abs(lat)
            t_moy = 27.0 - 0.45 * max(0.0, a - 15.0) - GRADIENT_C_PAR_M * altitude
            koppen = "Af" if a < 15 else "BSh" if a < 30 else "Csb" if a < 40 else "Cfb" if a < 55 else "Dfc"
            zone = {"Af": "Tropical", "BSh": "Subtropical sec", "Csb": "Tempéré chaud"}.get(
                koppen, "Tempéré" if koppen == "Cfb" else "Boréal"
            )
            pluie, gel = 800.0, max(0, int((12 - t_moy) * 12))
            t_min = t_moy - 22
        return ClimatOut(
            zone=zone,
            code_koppen=koppen,
            rusticite_usda=_rusticite(t_min),
            temperature_moyenne_c=round(t_moy, 1),
            precipitations_mm=round(pluie + 0.5 * altitude, -1),
            jours_de_gel=int(gel + altitude / 25),
            altitude_m=None if altitude_m is None else round(altitude_m, 1),
            source="estimation",
        )
