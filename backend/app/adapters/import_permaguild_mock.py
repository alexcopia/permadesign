from ..ports.import_permaguild import PermaguildImportPort
from ..schemas.imports import ImportElementIn, ImportRequest

# Jeu d'exemple imitant un export PermaGuild (« ERP Guild API ») : quelques
# guildes géolocalisées autour du tiers-lieu de démonstration, à mapper en
# éléments (type guilde, avec la référence externe du modèle de guilde).
_EXEMPLE = [
    {"nom": "Guilde pommier (PG)", "lat": 47.68668, "lon": -0.87232, "ref": "PG-GUILD-101"},
    {"nom": "Guilde noyer (PG)", "lat": 47.68655, "lon": -0.87255, "ref": "PG-GUILD-102"},
    {"nom": "Guilde petits fruits (PG)", "lat": 47.68675, "lon": -0.87258, "ref": "PG-GUILD-103"},
]


class PermaguildImportMock(PermaguildImportPort):
    def recuperer(self, scenario_id: int) -> ImportRequest:
        elements = [
            ImportElementIn(
                type="guilde",
                primitive="point",
                nom=g["nom"],
                coords=[(g["lat"], g["lon"])],
                reference_externe=g["ref"],
            )
            for g in _EXEMPLE
        ]
        return ImportRequest(systeme="gps", elements=elements, perspective_nom="PermaGuild")
