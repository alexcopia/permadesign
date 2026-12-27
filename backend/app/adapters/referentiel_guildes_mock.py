"""Mock du référentiel de guildes. Nommage aligné sur l'API ERP Guild
(03_ERP_guild_API.yaml : Guild.name/shortname/guild_type, PlantInGuild.layer/use)
et sur les 4 catégories de guildes du glossaire méthodologique (§7)."""

from ..ports.referentiel_guildes import ReferentielGuildesPort

GUILDES_MODELES = [
    {
        "id": 1,
        "name": "Guilde du pommier",
        "shortname": "POM",
        "description": "Pommier accompagné de consoude, ciboulette et trèfle blanc.",
        "guild_type": "PERMA",
        "categorie": "nourriciere",
        "zones_compatibles": [1, 2, 3],
        "plants": [
            {"botanical_name": "Malus domestica", "common_name": "Pommier", "layer": "tree", "use": "Feeders"},
            {"botanical_name": "Symphytum officinale", "common_name": "Consoude", "layer": "herb", "use": "Fertilisers"},
            {"botanical_name": "Allium schoenoprasum", "common_name": "Ciboulette", "layer": "herb", "use": "Protectors"},
            {"botanical_name": "Trifolium repens", "common_name": "Trèfle blanc", "layer": "ground_cover", "use": "Fertilisers"},
        ],
    },
    {
        "id": 2,
        "name": "Guilde d'établissement sol vivant",
        "shortname": "ETB",
        "description": "Engrais verts préparant la zone pour une guilde suivante.",
        "guild_type": "ESTABLISHMENT",
        "categorie": "etablissement",
        "zones_compatibles": [2, 3, 3.5, 4],
        "plants": [
            {"botanical_name": "Sinapis alba", "common_name": "Moutarde blanche", "layer": "herb", "use": "Fertilisers"},
            {"botanical_name": "Secale cereale", "common_name": "Seigle", "layer": "herb", "use": "Mulchers"},
            {"botanical_name": "Phacelia tanacetifolia", "common_name": "Phacélie", "layer": "herb", "use": "Attractors"},
        ],
    },
    {
        "id": 3,
        "name": "Guilde de mare vivante",
        "shortname": "MAR",
        "description": "Hélophytes et hydrophytes structurant une mare en écosystème.",
        "guild_type": "SUPPORT",
        "categorie": "biodiversite",
        "zones_compatibles": [2, 3, 4],
        "plants": [
            {"botanical_name": "Phragmites australis", "common_name": "Roseau commun", "layer": "helophytes", "use": "Protectors"},
            {"botanical_name": "Nymphaea alba", "common_name": "Nénuphar blanc", "layer": "hydrophytes", "use": "Attractors"},
            {"botanical_name": "Iris pseudacorus", "common_name": "Iris des marais", "layer": "helophytes", "use": "Attractors"},
        ],
    },
    {
        "id": 4,
        "name": "Guilde brise-vent",
        "shortname": "BRV",
        "description": "Haie composite de confort : aulne, noisetier, églantier.",
        "guild_type": "ORNAMENTAL",
        "categorie": "paysagere",
        "zones_compatibles": [3, 3.5, 4],
        "plants": [
            {"botanical_name": "Alnus glutinosa", "common_name": "Aulne glutineux", "layer": "tree", "use": "Protectors"},
            {"botanical_name": "Corylus avellana", "common_name": "Noisetier", "layer": "shrub", "use": "Feeders"},
            {"botanical_name": "Rosa canina", "common_name": "Églantier", "layer": "shrub", "use": "Attractors"},
        ],
    },
    {
        "id": 5,
        "name": "Guilde du noyer",
        "shortname": "NOY",
        "description": "Noyer en canopée, cassis et menthe tolérants à la juglone.",
        "guild_type": "PERMA",
        "categorie": "nourriciere",
        "zones_compatibles": [3, 3.5],
        "plants": [
            {"botanical_name": "Juglans regia", "common_name": "Noyer commun", "layer": "canopy", "use": "Feeders"},
            {"botanical_name": "Ribes nigrum", "common_name": "Cassissier", "layer": "shrub", "use": "Feeders"},
            {"botanical_name": "Mentha spicata", "common_name": "Menthe verte", "layer": "ground_cover", "use": "Protectors"},
        ],
    },
    {
        "id": 6,
        "name": "Guilde des trois sœurs",
        "shortname": "TRS",
        "description": "Maïs tuteur, haricot fixateur, courge couvre-sol.",
        "guild_type": "vegetable",
        "categorie": "nourriciere",
        "zones_compatibles": [1, 2],
        "plants": [
            {"botanical_name": "Zea mays", "common_name": "Maïs", "layer": "herb", "use": "Supporters"},
            {"botanical_name": "Phaseolus vulgaris", "common_name": "Haricot grimpant", "layer": "climbing", "use": "Fertilisers"},
            {"botanical_name": "Cucurbita pepo", "common_name": "Courge", "layer": "ground_cover", "use": "Mulchers"},
        ],
    },
]


class ReferentielGuildesMock(ReferentielGuildesPort):
    async def rechercher(self, zone_permacole: float | None, publiques: bool = False) -> list[dict]:
        if zone_permacole is None:
            return GUILDES_MODELES
        return [
            g
            for g in GUILDES_MODELES
            if any(abs(z - zone_permacole) <= 0.5 for z in g["zones_compatibles"])
        ]
