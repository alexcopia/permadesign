"""Pluies mensuelles estimées d'un terrain (spec 11.4). Pur.

La pluie annuelle du climat est répartie selon le régime de sa zone ; les cumuls
rares s'en déduisent par une loi gamma, usuelle pour les pluies mensuelles. Régimes
et variabilités sont des ordres de grandeur, à remplacer par les relevés d'une
station.
"""

from ..schemas.precipitations import PrecipitationsOut

ZONE_DEFAUT = "Océanique altéré"

# Part de la pluie annuelle tombant chaque mois, de janvier à décembre (%).
_REGIMES = {
    "Océanique altéré": (8.5, 7, 7.5, 8, 9.5, 8, 8.5, 7.5, 8, 9.5, 9, 9),
    "Océanique franc": (11.5, 9, 8, 7.5, 7, 5.5, 5.5, 5.5, 7.5, 10.5, 11, 11.5),
    "Océanique aquitain": (9.5, 8, 7.5, 9, 8.5, 6.5, 5.5, 6.5, 8.5, 9.5, 11, 10),
    "Semi-continental": (7.5, 7, 7.5, 7.5, 9.5, 9, 9, 8.5, 8.5, 9, 8.5, 8.5),
    "Montagnard": (8.5, 7.5, 7.5, 8, 9.5, 9, 8, 8.5, 8.5, 8.5, 8.5, 8),
    "Méditerranéen": (9, 7.5, 7, 9, 7, 4.5, 2.5, 4.5, 12, 15, 12.5, 9.5),
}
# Écart type d'un cumul mensuel rapporté à sa moyenne.
_VARIABILITE = {"Océanique franc": 0.5, "Semi-continental": 0.5, "Montagnard": 0.5, "Méditerranéen": 0.8}
_VARIABILITE_DEFAUT = 0.55
# Loi normale : valeurs dépassées 1 fois sur 10 et 1 fois sur 100.
_U10, _U100 = 1.2816, 2.3263


def _rapport_gamma(variabilite: float, u: float) -> float:
    """Quantile d'une loi gamma rapporté à sa moyenne (Wilson et Hilferty)."""
    return (1 - variabilite**2 / 9 + u * variabilite / 3) ** 3


def estimer(zone_climatique: str, annuelle_mm: float) -> PrecipitationsOut:
    zone = zone_climatique if zone_climatique in _REGIMES else ZONE_DEFAUT
    regime = _REGIMES[zone]
    variabilite = _VARIABILITE.get(zone, _VARIABILITE_DEFAUT)
    moyennes = [annuelle_mm * part / sum(regime) for part in regime]

    def rares(u: float) -> list[float]:
        return [round(m * _rapport_gamma(variabilite, u), 1) for m in moyennes]

    return PrecipitationsOut(
        moyennes=[round(m, 1) for m in moyennes],
        decennales=rares(_U10),
        centennales=rares(_U100),
        reference=(
            f"Estimation de PermaDesign : {annuelle_mm:.0f} mm/an (carte Climat) répartis selon le régime "
            f"« {zone} » ; décennale et centennale d’après une loi gamma. À remplacer par les relevés d’une station."
        ),
        source="estimation",
    )
