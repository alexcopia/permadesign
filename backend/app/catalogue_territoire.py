"""Catalogue de l'échelle « territoire » : secteurs et risques, franchissements d'eau,
trame verte et bleue, communs, pôles, et terrains intégrés.

Sémiologie (champs de `icone`, lus par le frontend) : la **couleur** dit la nature
d'une zone, l'**épaisseur** et le **tireté** hiérarchisent les lignes, la **trame**
(hachures, orientées par `angle`) superpose les contraintes sans masquer ce qu'elles
recouvrent.
"""

from .services.terrains_integres import TERRAIN_INTEGRE, ZONE_TERRAIN

TERRITOIRE = ["territoire"]
DEUX_ECHELLES = ["terrain", "territoire"]

# Types du terrain qui se posent aussi sur un territoire (l'eau et le relief y ont le
# plus de portée ; migration 0024 pour les bases existantes).
COMMUNS_AUX_ECHELLES = {
    "mare", "fosse", "noue", "canal", "baissiere", "zone_baissieres", "source", "ruisseau",
    "ligne_niveau", "zone_pentue", "fleche_pente", "chemin", "zone_sol", "element_libre", "groupe",
}

CATEGORIES_TERRITOIRE = [
    ("continuites", "Trame verte et bleue", 10),
    ("franchissements", "Franchissements d'eau", 11),
    ("secteurs", "Secteurs et risques", 12),
    ("communs", "Communs", 13),
    ("poles", "Pôles", 14),
]

# Bilan de ressources d'un lieu : surplus à céder, besoins à couvrir.
CONNECTEURS = {
    "cle": "connecteurs",
    "libelle": "Ressources échangeables",
    "type": "connecteurs",
    "aide": "Surplus à céder et besoins à couvrir, à relier par des flux d'échanges",
}
ALEAS = ["Faible", "Moyen", "Fort", "Très fort"]
ALEA = {
    "cle": "alea",
    "libelle": "Niveau d'aléa",
    "type": "liste",
    "choix": ALEAS,
    "aide": "Plus il est fort, plus la trame est serrée",
}
DIRECTIONS_VENT = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"]
SAISONS = ["Hiver", "Équinoxe", "Été"]
NATURES_FRANCHISSEMENT = {
    "Exutoire de baissière": "Où une baissière rend son trop-plein",
    "Trop-plein de mare": "Où une mare ou une retenue déborde",
    "Fossé": "Un fossé franchit la limite",
    "Noue": "Une noue franchit la limite",
    "Canal": "Un canal franchit la limite",
    "Ruisseau": "Un cours d'eau franchit la limite",
    "Buse ou ponceau": "L'eau passe sous une voie",
    "Autre": "",
}


def _nombre(cle: str, libelle: str, unite: str, decimales: int = 0, **plus) -> dict:
    return {
        "cle": cle, "libelle": libelle, "type": "nombre", "unite": unite, "decimales": decimales, "min": 0, **plus
    }


def _zone(slug: str, libelle: str, nature: str, categorie: str, icone: dict, attributs: list, **plus) -> dict:
    return {
        "slug": slug,
        "libelle": libelle,
        "primitives": ["polygone"],
        "categorie_erp_defaut": "GNR",
        "est_zone": nature,
        "schema_attributs": attributs,
        "icone": {"forme": "losange", **icone},
        "categories_menu": [categorie],
        "echelles": TERRITOIRE,
        **plus,
    }


def _commun(slug: str, libelle: str, couleurs: tuple[str, str], attributs: list, **plus) -> dict:
    """Infrastructure partagée entre plusieurs terrains."""
    return {
        "slug": slug,
        "libelle": libelle,
        "primitives": ["polygone", "point"],
        "categorie_erp_defaut": "WRK",
        "schema_attributs": [
            *attributs,
            {"cle": "beneficiaires", "libelle": "Partagé entre", "type": "texte"},
            CONNECTEURS,
        ],
        "icone": {"couleur": couleurs[0], "couleur_contour": couleurs[1], "forme": "carre"},
        "categories_menu": ["communs"],
        "echelles": TERRITOIRE,
        **plus,
    }


def _pole(slug: str, libelle: str, couleurs: tuple[str, str], attributs: list) -> dict:
    icone = {"couleur": couleurs[0], "couleur_contour": couleurs[1]}
    return _zone(slug, libelle, "pole", "poles", icone, [*attributs, CONNECTEURS])


TYPES_TERRITOIRE: list[dict] = [
    {
        # Boîte grise : le terrain vu du territoire. Posé par l'intégration seulement.
        **_zone(
            TERRAIN_INTEGRE,
            "Terrain",
            ZONE_TERRAIN,
            "zone",
            {"couleur": "#a7a59c", "couleur_contour": "#4d4b45"},
            [
                {"cle": "terrain_id", "libelle": "Terrain", "type": "reference", "masque": True},
                {"cle": "code", "libelle": "Code", "type": "texte", "masque": True},
                CONNECTEURS,
            ],
        ),
        "masque_toolbar": True,
        "categories_menu": [],
    },
    # --- Lignes hiérarchisées ----------------------------------------------------
    {
        "slug": "voie",
        "libelle": "Voie",
        "primitives": ["ligne"],
        "categorie_erp_defaut": "CMP",
        "schema_attributs": [
            {
                "cle": "rang",
                "libelle": "Rang",
                "type": "liste",
                "choix": ["Structurante", "Liaison", "Desserte"],
                "aide": "Règle l'épaisseur du trait",
            },
        ],
        "icone": {"couleur": "#8a8478", "couleur_contour": "#55504a", "forme": "trait", "epaisseur": 4},
        "categories_menu": ["circulation"],
        "echelles": TERRITOIRE,
    },
    {
        "slug": "limite",
        "libelle": "Limite",
        "primitives": ["ligne"],
        "categorie_erp_defaut": "CMP",
        "schema_attributs": [
            {
                "cle": "rang",
                "libelle": "Rang",
                "type": "liste",
                "choix": ["Administrative", "Propriété", "Protection", "Projet"],
                "aide": "Règle l'épaisseur et le tireté du trait",
            },
        ],
        "icone": {
            "couleur": "#5b4a6b", "couleur_contour": "#3f3350", "forme": "trait", "pointille": True, "epaisseur": 3,
        },
        "categories_menu": ["clotures_limites"],
        "echelles": TERRITOIRE,
    },
    # --- Trame verte et bleue ------------------------------------------------------
    {
        "slug": "haie",
        "libelle": "Haie",
        "primitives": ["ligne"],
        "categorie_erp_defaut": "WRK",
        "schema_attributs": [
            _nombre("largeur_m", "Largeur", "m", 1),
            {
                "cle": "strate",
                "libelle": "Strate",
                "type": "liste",
                "choix": ["Basse", "Arbustive", "Arborée"],
            },
        ],
        "icone": {"couleur": "#5f9150", "couleur_contour": "#3a5f30", "forme": "trait", "epaisseur": 4},
        "categories_menu": ["continuites", "vegetal"],
        "echelles": DEUX_ECHELLES,
    },
    {
        "slug": "bande_boisee",
        "libelle": "Bande boisée",
        "primitives": ["polygone", "ligne"],
        "categorie_erp_defaut": "WRK",
        "schema_attributs": [_nombre("largeur_m", "Largeur", "m", 1)],
        "icone": {"couleur": "#3f7a45", "couleur_contour": "#275030", "forme": "trait", "epaisseur": 7},
        "categories_menu": ["continuites", "vegetal"],
        "echelles": DEUX_ECHELLES,
    },
    {
        "slug": "mare_bordure",
        "libelle": "Mare en bordure",
        "primitives": ["point", "cercle", "polygone"],
        "categorie_erp_defaut": "WRK",
        "schema_attributs": [{"cle": "permanente", "libelle": "En eau toute l'année", "type": "booleen"}],
        "icone": {"couleur": "#4f8fb8", "couleur_contour": "#2d5f80", "forme": "goutte"},
        "categories_menu": ["continuites", "eau"],
        "echelles": TERRITOIRE,
    },
    {
        "slug": "corridor_ecologique",
        "libelle": "Corridor écologique",
        "primitives": ["ligne"],
        "categorie_erp_defaut": "GNR",
        "schema_attributs": [
            {
                "cle": "trame",
                "libelle": "Trame",
                "type": "liste",
                "choix": ["Verte", "Bleue", "Verte et bleue"],
                "aide": "Règle la couleur du corridor",
            },
            {
                "cle": "etat",
                "libelle": "État",
                "type": "liste",
                "choix": ["Fonctionnel", "À restaurer", "À créer"],
                "aide": "Trait plein s'il fonctionne, tireté sinon",
            },
        ],
        "icone": {"couleur": "#6aa35e", "couleur_contour": "#3a5f30", "forme": "trait", "epaisseur": 12},
        "categories_menu": ["continuites"],
        "echelles": TERRITOIRE,
    },
    # --- Franchissements d'eau ------------------------------------------------------
    {
        "slug": "franchissement_eau",
        "libelle": "Franchissement d'eau",
        "primitives": ["point"],
        "categorie_erp_defaut": "WRK",
        "schema_attributs": [
            {
                "cle": "nature",
                "libelle": "Nature",
                "type": "liste",
                "choix": list(NATURES_FRANCHISSEMENT),
                "aides_choix": NATURES_FRANCHISSEMENT,
            },
            {"cle": "sens", "libelle": "Sens", "type": "liste", "choix": ["Sortie", "Entrée"]},
            _nombre("debit_l_s", "Débit de pointe", "L/s", 1),
        ],
        "icone": {"couleur": "#2f7fb5", "couleur_contour": "#174a70", "forme": "losange"},
        "categories_menu": ["franchissements", "eau"],
        "echelles": TERRITOIRE,
    },
    # --- Secteurs et risques -----------------------------------------------------------
    _zone(
        "secteur_vent",
        "Vent dominant",
        "secteur",
        "secteurs",
        {"couleur": "#5f7f99", "couleur_contour": "#3c5468", "trame": "vent"},
        [
            {
                "cle": "origine",
                "libelle": "Vent venant du",
                "type": "liste",
                "choix": DIRECTIONS_VENT,
                "aide": "Oriente la trame et la flèche",
            },
            {
                "cle": "saison",
                "libelle": "Saison",
                "type": "liste",
                "choix": ["Hiver", "Été", "Toute l'année"],
            },
        ],
    ),
    _zone(
        "secteur_incendie",
        "Risque d'incendie",
        "secteur",
        "secteurs",
        {"couleur": "#c8452a", "couleur_contour": "#8a2a16", "trame": "hachures", "angle": 45},
        [ALEA],
    ),
    _zone(
        "secteur_inondation",
        "Risque d'inondation",
        "secteur",
        "secteurs",
        {"couleur": "#2c67b0", "couleur_contour": "#183f73", "trame": "hachures", "angle": 0},
        [ALEA, _nombre("periode_retour_ans", "Période de retour", "ans")],
    ),
    _zone(
        "secteur_risque",
        "Autre risque",
        "secteur",
        "secteurs",
        {"couleur": "#86509b", "couleur_contour": "#573066", "trame": "hachures", "angle": 135},
        [
            {
                "cle": "nature",
                "libelle": "Nature",
                "type": "liste",
                "choix": [
                    "Mouvement de terrain", "Retrait-gonflement des argiles", "Érosion", "Avalanche",
                    "Submersion marine", "Pollution", "Technologique", "Autre",
                ],
            },
            ALEA,
        ],
    ),
    _zone(
        "ombre_portee",
        "Ombre portée",
        "secteur",
        "secteurs",
        {"couleur": "#4a4a63", "couleur_contour": "#2e2e42", "trame": "croisees", "angle": 45},
        [
            {"cle": "saison", "libelle": "Saison", "type": "liste", "choix": SAISONS},
            _nombre("part_jour_pct", "Part du jour à l'ombre, au moins", "%", max=100),
            # Posée par le calcul : remplacée au suivant (services/ombres.py).
            {"cle": "calculee", "libelle": "Calculée", "type": "booleen", "masque": True},
        ],
    ),
    {
        "slug": "grand_batiment",
        "libelle": "Grand bâtiment",
        "primitives": ["polygone"],
        "categorie_erp_defaut": "CMP",
        "schema_attributs": [
            _nombre("hauteur_m", "Hauteur", "m", 1, aide="Prise en compte dans le calcul des ombres portées"),
        ],
        "icone": {"couleur": "#7b6f69", "couleur_contour": "#463e3a", "forme": "carre"},
        "categories_menu": ["secteurs"],
        "echelles": TERRITOIRE,
    },
    # --- Communs : infrastructures partagées -------------------------------------------
    _commun(
        "retenue_collinaire", "Retenue collinaire", ("#4d8fb0", "#2b5a74"),
        [_nombre("volume_m3", "Volume utile", "m³")],
    ),
    _commun(
        "plateforme_compostage", "Plateforme de compostage", ("#8a6238", "#553a1e"),
        [_nombre("capacite_t_an", "Capacité", "t/an")],
    ),
    _commun(
        "pepiniere", "Pépinière communautaire", ("#7fae4f", "#4c6e2a"),
        [_nombre("capacite_plants_an", "Production", "plants/an")],
    ),
    _commun("atelier_transformation", "Atelier de transformation", ("#c58a4a", "#80552a"), []),
    _commun(
        "zone_stockage", "Zone de stockage", ("#9c8f7a", "#5f5646"),
        [_nombre("volume_m3", "Volume", "m³")],
    ),
    _commun(
        "methanisation", "Unité de méthanisation", ("#a99a2e", "#665c14"),
        [
            _nombre("intrants_t_an", "Intrants", "t/an"),
            _nombre("production_kwh_an", "Production", "kWh/an"),
        ],
    ),
    # --- Pôles : zonage fonctionnel -------------------------------------------------------
    _pole("pole_transformation", "Pôle de transformation", ("#d08a3c", "#8a5518"), []),
    _pole("pole_energie", "Pôle énergétique", ("#dcb92f", "#8a7110"), []),
    _pole("reservoir_biodiversite", "Réservoir de biodiversité", ("#4d9a55", "#2a6232"), []),
    _pole(
        "bassin_consommation", "Bassin de consommation", ("#b8607f", "#793850"),
        [_nombre("population", "Population", "hab.")],
    ),
]

# Ressources échangées entre terrains (slug, libellé, unité).
TYPES_FLUX_TERRITOIRE = [
    ("eau", "Eau", "m³"),
    ("fumier", "Fumier", "t"),
    ("broyat", "Broyat", "m³"),
    ("digestat", "Digestat", "m³"),
    ("dechets_organiques", "Déchets organiques", "t"),
    ("surplus_recolte", "Surplus de récolte", "t"),
    ("fourrage", "Fourrage et paille", "t"),
    ("bois", "Bois", "m³"),
    ("plants", "Plants et semences", "plant"),
    ("energie", "Énergie", "kWh"),
    ("entraide", "Matériel et entraide", "h"),
]
