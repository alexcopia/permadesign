"""Mock de PermaGuild, référentiel géographique des guildes implantées (suivi
agro-paysager). PermaGuild partage l'écosystème de l'ERP : une guilde implantée
EST l'objet ERP GuildImplantation (03_ERP_guild_API). Chaque guilde implantée a :
- son identité ERP typée (`guild_implantation:<id>`) → `reference_externe`,
  liaison idempotente avec l'élément du design (réimport = mise à jour, jamais
  de doublon), la même que celle des livraisons à l'ERP ;
- sa position relevée sur le terrain (GPS) → capture « vérifié terrain » ;
- son modèle dans le référentiel externe des guildes (catalogue) → attribut
  `guilde_modele` (identifiant du modèle, cf. referentiel_guildes_mock).
"""

from ..ports.import_permaguild import PermaguildImportPort
from ..schemas.imports import ImportElementIn, ImportRequest

SOURCE_PERMAGUILD = "permaguild"

# Guildes implantées autour du tiers-lieu de démonstration.
_GUILDES_IMPLANTEES = [
    {"id": 101, "nom": "Guilde pommier (PG)", "lat": 47.68668, "lon": -0.87232, "modele": 1, "categorie": "nourriciere"},
    {"id": 102, "nom": "Guilde sol vivant (PG)", "lat": 47.68655, "lon": -0.87255, "modele": 2, "categorie": "etablissement"},
    {"id": 103, "nom": "Guilde mare (PG)", "lat": 47.68675, "lon": -0.87258, "modele": 3, "categorie": "biodiversite"},
]


class PermaguildImportMock(PermaguildImportPort):
    def recuperer(self, scenario_id: int) -> ImportRequest:
        elements = [
            ImportElementIn(
                type="guilde",
                primitive="point",
                nom=g["nom"],
                coords=[(g["lat"], g["lon"])],
                reference_externe=f"guild_implantation:{g['id']}",
                attributs={"guilde_modele": g["modele"], "categorie_guilde": g["categorie"]},
            )
            for g in _GUILDES_IMPLANTEES
        ]
        return ImportRequest(
            systeme="gps",
            elements=elements,
            source=SOURCE_PERMAGUILD,
            mode="releve_terrain",
            perspective_nom="PermaGuild",
        )
