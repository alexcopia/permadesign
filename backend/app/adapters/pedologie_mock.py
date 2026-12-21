"""Pédologie estimée (mock) : grands ensembles de sols de la France
métropolitaine d'après la zone climatique (position, altitude), sinon un sol
brun moyen. Valeurs indicatives, déterministes, sans appel réseau."""

from ..ports.pedologie import PedologiePort
from ..schemas.pedologie import PedologieOut
from .climat_mock import _en_france, _zone_france

# zone → (UTS, texture, pH, profondeur cm, réserve utile mm, drainage, MO %)
SOLS = {
    "Méditerranéen": ("Calcosol argilo-calcaire", "argilo-calcaire", 8.1, 50, 70.0, "bon", 1.5),
    "Océanique franc": ("Brunisol acide limono-sableux", "limono-sableuse", 5.8, 70, 110.0, "bon", 4.0),
    "Océanique aquitain": ("Podzosol sableux", "sableuse", 5.0, 80, 50.0, "bon", 2.5),
    "Océanique altéré": ("Luvisol limoneux", "limoneuse", 6.5, 90, 150.0, "moyen", 2.2),
    "Semi-continental": ("Brunisol argilo-limoneux", "limono-argileuse", 7.0, 80, 140.0, "moyen", 2.8),
    "Montagnard": ("Alocrisol caillouteux", "limono-sableuse", 5.3, 40, 60.0, "bon", 6.0),
}
DEFAUT = ("Sol brun limoneux", "limoneuse", 6.5, 70, 120.0, "moyen", 2.5)


class PedologieMock(PedologiePort):
    async def caracteriser(self, lat: float, lon: float, altitude_m: float | None) -> PedologieOut:
        sol = SOLS[_zone_france(lat, lon, altitude_m or 0.0)] if _en_france(lat, lon) else DEFAUT
        uts, texture, ph, profondeur, ru, drainage, mo = sol
        return PedologieOut(
            unite_typologique=uts,
            texture=texture,
            ph=ph,
            profondeur_cm=profondeur,
            reserve_utile_mm=ru,
            drainage=drainage,
            matiere_organique_pct=mo,
            source="estimation",
        )
