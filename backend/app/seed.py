from sqlalchemy import select
from sqlalchemy.orm import Session

from .catalogue_territoire import (
    CATEGORIES_TERRITOIRE,
    COMMUNS_AUX_ECHELLES,
    DEUX_ECHELLES,
    TYPES_FLUX_TERRITOIRE,
    TYPES_TERRITOIRE,
)
from .models import (
    Annotation,
    CategorieMenu,
    Element,
    Flux,
    PartageScenario,
    RendementSnapshot,
    Scenario,
    Terrain,
    TypeCatalogue,
    TypeFlux,
    User,
)
from .schemas.element import CaptureTerrainCreate
from .schemas.geometrie import GeometrieCercle
from .schemas.pedologie import TEXTURES
from .services import elements as elements_service
from .services import hydrologie, securite
from .services import zones as zones_service


def _utilisateur_demo(session: Session, email: str, nom: str, mot_de_passe: str) -> User:
    """Crée (ou récupère) un compte démo de façon idempotente."""
    existant = session.scalars(select(User).where(User.email == email)).first()
    if existant is not None:
        return existant
    user = User(
        email=email,
        nom=nom,
        mot_de_passe_hash=securite.hacher(mot_de_passe),
        parametres={},
    )
    session.add(user)
    session.flush()
    return user

# --- Catalogue (édité en back-office, spec 12.13) ---------------------------

CATEGORIES_MENU = [
    ("eau", "Eau", 1),
    ("structures_legeres", "Structures légères", 2),
    ("circulation", "Circulation", 3),
    ("vegetal", "Végétal", 4),
    ("elevage", "Élevage", 5),
    ("clotures_limites", "Clôtures et limites", 6),
    ("energie", "Énergie", 7),
    ("zone", "Zone", 8),
    ("topologie", "Topologie", 9),
    *CATEGORIES_TERRITOIRE,
]

# Couverture du sol d'une zone permacole → ce qu'elle recouvre (infobulle de chaque choix).
COUVERTURES_SOL = {
    "Boisé": "Bois et forêt",
    "Prairie": "Prairie, pâturage",
    "Autres cultures": "Céréales, semis dense, engrais verts",
    "Cultures sarclées": "Cultures en rangs espacés, non paillés",
    "Semi-perméable": "Chemin en graviers, terre battue, pavés drainants, dalle gazon",
    "Imperméable": "Toiture, béton, enrobé, roche affleurante",
}

# Hypothèses du dimensionnement hydraulique (spec 6.7), sur une baissière ou sur
# toute sa zone. Vides, elles sont estimées d'après le terrain.
HYPOTHESES_HYDRAULIQUES = [
    {
        "cle": "occupation",
        "libelle": "Couverture du sol en amont",
        "type": "liste",
        "choix": list(COUVERTURES_SOL),
        "aides_choix": COUVERTURES_SOL,
        "aide": "Vide : d'après les zones permacoles du bassin ; prairie ailleurs",
    },
    {"cle": "type_sol", "libelle": "Type de sol", "type": "liste", "choix": list(hydrologie.SOLS)},
    {
        "cle": "infiltration_mm_h",
        "libelle": "Vitesse d'infiltration",
        "type": "nombre",
        "unite": "mm/h",
        "decimales": 1,
        "min": 0,
        "aide": "Mesurée sur place de préférence (essai d'infiltration)",
    },
    {"cle": "formule_tc", "libelle": "Temps de concentration", "type": "liste", "choix": list(hydrologie.FORMULES)},
    {
        "cle": "duree_pluie_min",
        "libelle": "Durée de l'averse (volumes)",
        "type": "nombre",
        "unite": "min",
        "decimales": 0,
        "min": 6,
        "max": 1440,
    },
    {
        "cle": "region_pluie",
        "libelle": "Région de pluviométrie",
        "type": "liste",
        "choix": list(hydrologie.REGIONS),
        "aide": "I : moitié nord et Bretagne ; II : sud-ouest et est ; III : Méditerranée",
    },
    {"cle": "montana_a10", "libelle": "Montana a, 10 ans", "type": "nombre", "unite": "mm/min", "decimales": 3, "min": 0},
    {"cle": "montana_b10", "libelle": "Montana b, 10 ans", "type": "nombre", "decimales": 3, "min": 0, "max": 0.99},
    {"cle": "montana_a100", "libelle": "Montana a, 100 ans", "type": "nombre", "unite": "mm/min", "decimales": 3, "min": 0},
    {
        "cle": "montana_b100",
        "libelle": "Montana b, 100 ans",
        "type": "nombre",
        "decimales": 3,
        "min": 0,
        "max": 0.99,
        "aide": "Coefficients de la station Météo-France la plus proche, si vous les avez",
    },
]
HYPOTHESES_HYDRAULIQUES = [{**c, "groupe": "hydraulique"} for c in HYPOTHESES_HYDRAULIQUES]
SURFACE_ALIMENTATION = {
    "cle": "surface_alimentation_m2",
    "libelle": "Surface d'alimentation",
    "type": "nombre",
    "unite": "m²",
    "decimales": 0,
    "min": 1,
    "aide": "À préciser si l'eau vient de plus loin que le relief importé",
    "groupe": "hydraulique",
}

# Communes à la baissière et à la zone, qui les transmet aux siennes.
DIMENSIONS_BAISSIERE = [
    {
        "cle": "largeur_m",
        "libelle": "Largeur",
        "type": "nombre",
        "unite": "m",
        "decimales": 2,
        "min": 0.2,
        "aide": "Habituellement 0,6 à 1,5 m",
    },
    {
        "cle": "profondeur_m",
        "libelle": "Profondeur",
        "type": "nombre",
        "unite": "m",
        "decimales": 2,
        "min": 0.05,
        "aide": "Habituellement 0,3 à 0,5 m",
    },
    {
        "cle": "hauteur_bourrelet_m",
        "libelle": "Hauteur du bourrelet (tertre)",
        "type": "nombre",
        "unite": "m",
        "decimales": 2,
        "min": 0.05,
        "aide": "Fait de la terre extraite : plus il est haut, plus il est étroit",
    },
    {
        "cle": "largeur_trop_plein_m",
        "libelle": "Largeur du trop-plein",
        "type": "nombre",
        "unite": "m",
        "decimales": 2,
        "min": 0.1,
        "aide": "Vide : 1 m",
    },
]

TYPES_CATALOGUE: list[dict] = [
    {
        "slug": "guilde",
        "libelle": "Guilde",
        "primitives": ["point", "cercle", "polygone"],
        "categorie_erp_defaut": "GLD",
        "cultivable": True,
        "schema_attributs": [
            {
                "cle": "categorie_guilde",
                "libelle": "Catégorie de guilde",
                "type": "liste",
                "choix": ["etablissement", "nourriciere", "biodiversite", "paysagere"],
            },
            {
                "cle": "pratique_culturale",
                "libelle": "Pratique culturale",
                "type": "liste",
                "choix": ["permaculture", "maraichage_intensif", "verger", "prairie"],
            },
            {
                "cle": "guilde_modele",
                "libelle": "Guilde-modèle (référentiel)",
                "type": "reference",
                "referentiel": "guildes",
            },
        ],
        "icone": {"couleur": "#5d8a54", "couleur_contour": "#3c5c36", "forme": "cercle"},
        "categories_menu": ["vegetal"],
    },
    {
        "slug": "mare",
        "libelle": "Mare",
        "primitives": ["cercle", "ellipse", "polygone"],
        "categorie_erp_defaut": "WRK",
        "schema_attributs": [
            {"cle": "profondeur_m", "libelle": "Profondeur", "type": "nombre", "unite": "m"},
            {"cle": "permanente", "libelle": "En eau toute l'année", "type": "booleen"},
        ],
        "icone": {"couleur": "#6e94a8", "couleur_contour": "#4a6b7d", "forme": "goutte"},
        "categories_menu": ["eau"],
    },
    {
        "slug": "recuperateur_eau",
        "libelle": "Récupérateur d'eau",
        "primitives": ["point"],
        "categorie_erp_defaut": "WRK",
        "schema_attributs": [
            {"cle": "capacite_l", "libelle": "Capacité", "type": "nombre", "unite": "L"},
        ],
        "icone": {"couleur": "#7d99a6", "couleur_contour": "#4a6b7d", "forme": "carre"},
        "categories_menu": ["eau"],
    },
    {
        "slug": "serre",
        "libelle": "Serre",
        "primitives": ["polygone"],
        "categorie_erp_defaut": "WRK",
        "pose_rectangulaire": True,
        "schema_attributs": [
            {"cle": "hauteur_m", "libelle": "Hauteur", "type": "nombre", "unite": "m"},
            {"cle": "chauffee", "libelle": "Chauffée", "type": "booleen"},
        ],
        "icone": {"couleur": "#a8a08a", "couleur_contour": "#6b6457", "forme": "losange"},
        "categories_menu": ["structures_legeres"],
    },
    {
        "slug": "pergola",
        "libelle": "Pergola",
        "primitives": ["polygone"],
        "categorie_erp_defaut": "WRK",
        "pose_rectangulaire": True,
        "schema_attributs": [
            {"cle": "hauteur_m", "libelle": "Hauteur", "type": "nombre", "unite": "m"},
        ],
        "icone": {"couleur": "#9a8f78", "couleur_contour": "#6b6457", "forme": "losange"},
        "categories_menu": ["structures_legeres"],
    },
    {
        "slug": "poulailler",
        "libelle": "Poulailler",
        "primitives": ["polygone"],
        "categorie_erp_defaut": "WRK",
        "pose_rectangulaire": True,
        "schema_attributs": [
            {"cle": "nb_poules", "libelle": "Nombre de poules", "type": "nombre"},
        ],
        "icone": {"couleur": "#8a6a4c", "couleur_contour": "#5f4832", "forme": "carre"},
        "categories_menu": ["structures_legeres", "elevage"],
    },
    {
        "slug": "chemin",
        "libelle": "Chemin",
        "primitives": ["ligne"],
        "categorie_erp_defaut": "WRK",
        "schema_attributs": [
            {
                "cle": "revetement",
                "libelle": "Revêtement",
                "type": "liste",
                "choix": ["herbe", "paillage", "gravier", "terre battue"],
            },
            {"cle": "largeur_m", "libelle": "Largeur", "type": "nombre", "unite": "m"},
        ],
        "icone": {"couleur": "#8f8779", "couleur_contour": "#6b6457", "forme": "trait", "pointille": True},
        "categories_menu": ["circulation"],
    },
    {
        "slug": "zone_permacole",
        "libelle": "Zone permacole",
        "primitives": ["polygone"],
        "categorie_erp_defaut": "GNR",
        "est_zone": "permacole",
        "schema_attributs": [
            {
                "cle": "numero_zone",
                "libelle": "Numéro de zone (0–6, décimales autorisées)",
                "type": "nombre",
                "min": 0,
                "max": 6,
                "decimales": 2,
                # Pas des flèches : 0,5 sur une valeur ronde (multiple de 0,05),
                # 0,01 sur une valeur à précision fine (spec de saisie).
                "pas_dynamique": True,
            },
            {
                "cle": "couverture_sol",
                "libelle": "Couverture du sol principale",
                "type": "liste",
                "choix": list(COUVERTURES_SOL),
                "aides_choix": COUVERTURES_SOL,
            },
        ],
        "icone": {"couleur": "#7fa878", "couleur_contour": "#3c5c36", "forme": "losange"},
        "categories_menu": ["zone"],
    },
    {
        "slug": "zone_fonctionnelle",
        "libelle": "Zone fonctionnelle",
        "primitives": ["polygone"],
        "categorie_erp_defaut": "GNR",
        "est_zone": "fonctionnelle",
        "schema_attributs": [
            {"cle": "fonction", "libelle": "Fonction", "type": "texte"},
        ],
        "icone": {"couleur": "#7c8fa0", "couleur_contour": "#55677a", "forme": "losange"},
        "categories_menu": ["zone"],
    },
    {
        # Donnée du terrain, commune à ses scénarios (services/elements.creer_zone_sol).
        "slug": "zone_sol",
        "libelle": "Zone de sol",
        "primitives": ["polygone"],
        "categorie_erp_defaut": "GNR",
        "est_zone": "sol",
        "schema_attributs": [
            {
                "cle": "texture",
                "libelle": "Texture",
                "type": "liste",
                "choix": list(TEXTURES),
                "aide": "Vide : celle de la zone de sol qui l'entoure, sinon de la fiche du terrain",
            },
            {
                "cle": "profondeur_cm",
                "libelle": "Profondeur exploitable",
                "type": "nombre",
                "unite": "cm",
                "decimales": 0,
                "min": 0,
                "max": 500,
            },
            {
                "cle": "infiltration_mm_h",
                "libelle": "Vitesse d'infiltration",
                "type": "nombre",
                "unite": "mm/h",
                "decimales": 1,
                "min": 0,
                "aide": "Mesurée sur place (essai d'infiltration) ; vide : estimée d'après la texture",
            },
        ],
        "icone": {"couleur": "#a5795a", "couleur_contour": "#6b4a33", "forme": "losange"},
        "categories_menu": ["zone"],
    },
    # --- Topologie (relief et gestion de l'eau) ----------------------------
    {
        "slug": "fosse",
        "libelle": "Fossé",
        "primitives": ["ligne"],
        "categorie_erp_defaut": "WRK",
        "schema_attributs": [
            {"cle": "profondeur_m", "libelle": "Profondeur", "type": "nombre", "unite": "m"},
            {"cle": "largeur_m", "libelle": "Largeur", "type": "nombre", "unite": "m"},
        ],
        "icone": {"couleur": "#8a6a4c", "couleur_contour": "#5f4832", "forme": "trait"},
        "categories_menu": ["topologie", "eau"],
    },
    {
        "slug": "noue",
        "libelle": "Noue",
        "primitives": ["ligne"],
        "categorie_erp_defaut": "WRK",
        "schema_attributs": [
            {"cle": "profondeur_m", "libelle": "Profondeur", "type": "nombre", "unite": "m"},
            {"cle": "largeur_m", "libelle": "Largeur", "type": "nombre", "unite": "m"},
        ],
        "icone": {"couleur": "#6e94a8", "couleur_contour": "#4a6b7d", "forme": "trait"},
        "categories_menu": ["topologie", "eau"],
    },
    {
        "slug": "baissiere",
        "libelle": "Baissière (swale)",
        "primitives": ["ligne"],
        "categorie_erp_defaut": "WRK",
        "schema_attributs": [
            {"cle": "numero", "libelle": "Numéro (BS)", "type": "nombre", "decimales": 0, "min": 1, "masque": True},
            *DIMENSIONS_BAISSIERE,
            {
                "cle": "trop_plein",
                "libelle": "Trop-plein à l'extrémité",
                "type": "liste",
                "choix": ["A", "B"],
                "aide": "Point de sortie de l'eau en excès, où le bourrelet s'interrompt",
            },
            SURFACE_ALIMENTATION,
            *HYPOTHESES_HYDRAULIQUES,
            # Empreinte du tracé automatique : dit si la baissière a été retouchée.
            {"cle": "signature", "libelle": "Tracé automatique", "type": "texte", "masque": True},
        ],
        "icone": {"couleur": "#5f8aa0", "couleur_contour": "#3f6070", "forme": "trait"},
        "categories_menu": ["topologie", "eau"],
    },
    {
        # Zone dont le logiciel trace les baissières (spec 6.6). Repère, comme
        # toute zone ; choisie depuis la tuile « Baissière ».
        "slug": "zone_baissieres",
        "libelle": "Zone de baissières",
        "primitives": ["polygone"],
        "categorie_erp_defaut": "GNR",
        "est_zone": "fonctionnelle",
        "masque_toolbar": True,
        "schema_attributs": [
            {
                "cle": "denivele_m",
                "libelle": "Dénivelé moyen entre deux baissières",
                "type": "nombre",
                "unite": "m",
                "decimales": 2,
                "min": 0.05,
                "aide": "Règle leur espacement ; vide : selon la pente (20 m en pente faible, 5 m dès 15 %)",
            },
            {
                "cle": "espacement_m",
                "libelle": "Espacement (sans relief)",
                "type": "nombre",
                "unite": "m",
                "decimales": 1,
                "min": 3,
                "aide": "Seulement si le relief n'est pas importé, ou s'il est plat",
            },
            {
                "cle": "pente_pct",
                "libelle": "Pente vers le trop-plein",
                "type": "nombre",
                "unite": "%",
                "decimales": 2,
                "min": 0,
                "max": 3,
                "aide": "Vide ou 0 : de niveau, l'eau s'infiltre sur toute la longueur",
            },
            *DIMENSIONS_BAISSIERE,
            *HYPOTHESES_HYDRAULIQUES,
            {"cle": "pente_terrain_pct", "libelle": "Pente moyenne", "type": "nombre", "unite": "%", "masque": True},
        ],
        "icone": {"couleur": "#5f8aa0", "couleur_contour": "#3f6070", "forme": "losange"},
        "categories_menu": ["topologie", "eau"],
    },
    {
        # Source naturelle : préexistante (CMP), comme tout élément naturel du
        # terrain. Une source aménagée (tubée + bassin) se modélise en objet composite (ELT).
        "slug": "source",
        "libelle": "Source",
        "primitives": ["point"],
        "categorie_erp_defaut": "CMP",
        "schema_attributs": [
            {"cle": "debit_l_min", "libelle": "Débit", "type": "nombre", "unite": "L/min"},
            {"cle": "permanente", "libelle": "Permanente", "type": "booleen"},
        ],
        "icone": {"couleur": "#4a8ba8", "couleur_contour": "#2f5f78", "forme": "goutte"},
        "categories_menu": ["topologie", "eau"],
    },
    {
        # Ruisseau : cours d'eau naturel, préexistant (CMP).
        "slug": "ruisseau",
        "libelle": "Ruisseau",
        "primitives": ["ligne"],
        "categorie_erp_defaut": "CMP",
        "schema_attributs": [
            {"cle": "debit_l_min", "libelle": "Débit", "type": "nombre", "unite": "L/min"},
            {"cle": "permanent", "libelle": "Permanent", "type": "booleen"},
        ],
        "icone": {"couleur": "#4a8ba8", "couleur_contour": "#2f5f78", "forme": "trait"},
        "categories_menu": ["topologie", "eau"],
    },
    {
        "slug": "canal",
        "libelle": "Canal",
        "primitives": ["ligne"],
        "categorie_erp_defaut": "WRK",
        "schema_attributs": [
            {"cle": "largeur_m", "libelle": "Largeur", "type": "nombre", "unite": "m"},
            {"cle": "profondeur_m", "libelle": "Profondeur", "type": "nombre", "unite": "m"},
            {"cle": "pente_pct", "libelle": "Pente", "type": "nombre", "unite": "%"},
        ],
        "icone": {"couleur": "#5b8296", "couleur_contour": "#3f6070", "forme": "trait"},
        "categories_menu": ["topologie", "eau"],
    },
    {
        "slug": "ligne_niveau",
        "libelle": "Ligne de niveau",
        "primitives": ["ligne"],
        "categorie_erp_defaut": "CMP",
        "schema_attributs": [
            {"cle": "altitude", "libelle": "Altitude", "type": "nombre", "unite": "m", "decimales": 1},
        ],
        "icone": {"couleur": "#a58a5f", "couleur_contour": "#7a6440", "forme": "trait"},
        "categories_menu": ["topologie"],
    },
    {
        # Terrassement : plateforme aplanie à une cote (déblai et/ou remblai,
        # talus de raccordement). Ouvrage (WRK) modifiant le relief projeté du
        # scénario ; le MNT initial reste le préexistant (CMP).
        "slug": "terrassement",
        "libelle": "Terrassement",
        "primitives": ["polygone"],
        "categorie_erp_defaut": "WRK",
        "schema_attributs": [
            {
                "cle": "altitude_cible_m",
                "libelle": "Cote de plateforme (vide = équilibre déblai/remblai)",
                "type": "nombre",
                "unite": "m",
                "decimales": 2,
            },
            {
                "cle": "pente_talus",
                "libelle": "Pente des talus (H/V)",
                "type": "nombre",
                "decimales": 2,
                "min": 0.5,
                "max": 10,
            },
        ],
        "icone": {"couleur": "#b08d5e", "couleur_contour": "#7a5c36", "forme": "carre"},
        "categories_menu": ["topologie"],
    },
    {
        # Zone pentue (cuvette / colline / versant) : relief naturel (CMP).
        "slug": "zone_pentue",
        "libelle": "Zone pentue",
        "primitives": ["polygone"],
        "categorie_erp_defaut": "CMP",
        "schema_attributs": [
            {"cle": "pente_pct", "libelle": "Pente", "type": "nombre", "unite": "%", "min": 0, "max": 100},
            {
                "cle": "type_pente",
                "libelle": "Type de pente",
                "type": "liste",
                "choix": ["cuvette", "colline", "directionnelle"],
            },
            {
                "cle": "orientation_deg",
                "libelle": "Orientation (si directionnelle)",
                "type": "nombre",
                "unite": "°",
                "min": 0,
                "max": 360,
            },
        ],
        "icone": {"couleur": "#c2a878", "couleur_contour": "#8a7550", "forme": "losange"},
        "categories_menu": ["topologie"],
    },
    {
        "slug": "fleche_pente",
        "libelle": "Flèche de pente",
        "primitives": ["ligne"],
        "categorie_erp_defaut": "CMP",
        "schema_attributs": [
            {"cle": "pente_pct", "libelle": "Pente", "type": "nombre", "unite": "%", "min": 0, "max": 100},
        ],
        "icone": {"couleur": "#6b5f4a", "couleur_contour": "#4a4235", "forme": "trait"},
        "categories_menu": ["topologie"],
    },
    {
        "slug": "element_libre",
        "libelle": "Élément libre",
        "primitives": ["point", "cercle", "ellipse", "polygone", "ligne"],
        "categorie_erp_defaut": "GNR",
        "fixe_toolbar": True,
        "schema_attributs": [],
        "icone": {"couleur": "#8d8577", "couleur_contour": "#6b6457", "forme": "etoile"},
        "categories_menu": [],
    },
    {
        "slug": "groupe",
        "libelle": "Groupe (ELT)",
        "primitives": ["polygone"],
        "categorie_erp_defaut": "ELT",
        "masque_toolbar": True,
        "schema_attributs": [
            {"cle": "categorie_fonctionnelle", "libelle": "Catégorie fonctionnelle", "type": "texte"},
            {
                "cle": "ordre_grandeur",
                "libelle": "Ordre de grandeur estimé",
                "type": "texte",
            },
        ],
        "icone": {"couleur": "#7a7f6a", "couleur_contour": "#565b49", "forme": "losange"},
        "categories_menu": [],
    },
]
TYPES_CATALOGUE = [
    {**t, "echelles": DEUX_ECHELLES} if t["slug"] in COMMUNS_AUX_ECHELLES else t for t in TYPES_CATALOGUE
] + TYPES_TERRITOIRE

TYPES_FLUX = [
    ("paillage", "Paillage", "kg"),
    ("compost", "Compost", "kg"),
    ("aromates", "Aromates", "botte"),
    ("nourriture", "Nourriture", "kg"),
    ("transport_acces", "Transport / accès", "passage"),
    *TYPES_FLUX_TERRITOIRE,
]


def seed_catalogue(session: Session) -> None:
    # Upsert idempotent : on ajoute les catégories/types/flux manquants sans
    # toucher aux données existantes, pour que de nouveaux types (ex. Topologie)
    # apparaissent au redémarrage d'une base déjà peuplée.
    cat_existantes = {c.slug for c in session.scalars(select(CategorieMenu)).all()}
    for slug, libelle, ordre in CATEGORIES_MENU:
        if slug not in cat_existantes:
            session.add(CategorieMenu(slug=slug, libelle=libelle, ordre=ordre))
    types_existants = {t.slug for t in session.scalars(select(TypeCatalogue)).all()}
    for definition in TYPES_CATALOGUE:
        if definition["slug"] not in types_existants:
            session.add(TypeCatalogue(**definition))
    flux_existants = {f.slug for f in session.scalars(select(TypeFlux)).all()}
    for slug, libelle, unite in TYPES_FLUX:
        if slug not in flux_existants:
            session.add(TypeFlux(slug=slug, libelle=libelle, unite_defaut=unite))
    session.flush()


def seed_initial(session: Session, environnement: str) -> None:
    """Données posées au démarrage. Les comptes de démonstration ont un mot de
    passe public : jamais en production."""
    if environnement == "production":
        seed_catalogue(session)
        session.commit()
    else:
        seed_si_vide(session)


# --- Données de démonstration ------------------------------------------------


def seed_si_vide(session: Session) -> None:
    seed_catalogue(session)
    # Comptes de démonstration (idempotents), même si le terrain existe déjà.
    demo = _utilisateur_demo(session, "demo@permacopia.fr", "Démo", "demo1234")
    collab = _utilisateur_demo(session, "collab@permacopia.fr", "Collaborateur", "collab1234")
    if session.scalars(select(Terrain)).first() is not None:
        session.commit()
        return

    terrain = Terrain(
        nom="Tiers-lieu de Segré (démo)",
        ancrage_lat=47.6866,
        ancrage_lon=-0.8724,
        # Parcelle non carrée (contour en cellules de grille) enveloppant les
        # éléments de démonstration.
        contour=[[-3, -3], [26, -2], [28, 11], [16, 24], [-4, 19]],
        owner_id=demo.id,
    )
    session.add(terrain)
    session.flush()

    # Élément préexistant du Terrain (CMP), hérité par tous les scénarios (spec 9).
    session.add(
        Element(
            terrain_id=terrain.id,
            type_catalogue="mare",
            categorie_erp="CMP",
            primitive_geometrique="cercle",
            geometrie={"type": "cercle", "centre_x": 6, "centre_y": 12, "rayon": 2.2},
            attributs={"permanente": True},
            nom="Mare existante",
            description="Mare préexistante relevée à l'état des lieux.",
        )
    )

    scenario = Scenario(
        terrain_id=terrain.id,
        nom="Scénario de démonstration",
        owner_id=demo.id,
        est_reference=True,  # scénario de référence du terrain
    )
    session.add(scenario)
    session.flush()
    # Partage de démonstration : le collaborateur peut éditer ce scénario.
    session.add(PartageScenario(scenario_id=scenario.id, user_id=collab.id, role="editor"))
    session.flush()

    def ajouter(**kwargs) -> Element:
        element = Element(scenario_id=scenario.id, **kwargs)
        session.add(element)
        session.flush()
        return element

    # Zones permacoles (dégradé mono-teinte au rendu, numéro toujours affiché).
    ajouter(
        type_catalogue="zone_permacole",
        categorie_erp="GNR",
        primitive_geometrique="polygone",
        geometrie={"type": "polygone", "points": [[0, 0], [10, 0], [10, 8], [0, 8]], "rayon_angles": 0},
        attributs={"numero_zone": 1},
        nom="Zone 1 — abords",
    )
    ajouter(
        type_catalogue="zone_permacole",
        categorie_erp="GNR",
        primitive_geometrique="polygone",
        geometrie={"type": "polygone", "points": [[10, 0], [22, 0], [22, 14], [10, 14]], "rayon_angles": 0},
        attributs={"numero_zone": 2},
        nom="Zone 2 — vivaces",
    )
    ajouter(
        type_catalogue="zone_permacole",
        categorie_erp="GNR",
        primitive_geometrique="polygone",
        geometrie={"type": "polygone", "points": [[0, 8], [10, 8], [10, 14], [0, 14]], "rayon_angles": 0},
        attributs={"numero_zone": 3.5},
        nom="Zone 3,5 — jardin-forêt",
    )
    ajouter(
        type_catalogue="zone_fonctionnelle",
        categorie_erp="GNR",
        primitive_geometrique="polygone",
        geometrie={"type": "polygone", "points": [[3, 9], [9, 9], [9, 14], [3, 14]], "rayon_angles": 0},
        attributs={"fonction": "zone humide"},
        nom="Zone humide",
    )

    maison = ajouter(
        type_catalogue="element_libre",
        categorie_erp="GNR",
        primitive_geometrique="point",
        geometrie={"type": "point", "x": 2, "y": 2},
        nom="Maison",
        description="Logement principal (zone 0) — élément libre non catalogué.",
    )
    pommier = ajouter(
        type_catalogue="guilde",
        categorie_erp="GLD",
        primitive_geometrique="cercle",
        geometrie={"type": "cercle", "centre_x": 13, "centre_y": 5, "rayon": 2.5},
        attributs={"categorie_guilde": "nourriciere", "pratique_culturale": "verger", "guilde_modele": 1},
        nom="Guilde du pommier",
    )
    trois_soeurs = ajouter(
        type_catalogue="guilde",
        categorie_erp="GLD",
        primitive_geometrique="polygone",
        geometrie={"type": "polygone", "points": [[5, 4], [8, 4], [8, 7], [5, 7]], "rayon_angles": 0.4},
        attributs={"categorie_guilde": "nourriciere", "pratique_culturale": "maraichage_intensif", "guilde_modele": 6},
        nom="Guilde des trois sœurs",
    )
    ajouter(
        type_catalogue="guilde",
        categorie_erp="GLD",
        primitive_geometrique="point",
        geometrie={"type": "point", "x": 4, "y": 11},
        attributs={"categorie_guilde": "biodiversite"},
        nom="Guilde noisetier",
    )
    serre = ajouter(
        type_catalogue="serre",
        categorie_erp="WRK",
        primitive_geometrique="polygone",
        geometrie={"type": "polygone", "points": [[11, 9], [14, 9], [14, 11], [11, 11]], "rayon_angles": 0},
        attributs={"hauteur_m": 2.4, "chauffee": False},
        nom="Serre",
    )
    poulailler = ajouter(
        type_catalogue="poulailler",
        categorie_erp="WRK",
        primitive_geometrique="polygone",
        geometrie={"type": "polygone", "points": [[17, 9], [19.5, 9], [19.5, 11], [17, 11]], "rayon_angles": 0},
        attributs={"nb_poules": 8},
        nom="Poulailler",
    )
    ajouter(
        type_catalogue="recuperateur_eau",
        categorie_erp="WRK",
        primitive_geometrique="point",
        geometrie={"type": "point", "x": 3.4, "y": 0.8},
        attributs={"capacite_l": 1000},
        nom="Récupérateur d'eau",
    )
    ajouter(
        type_catalogue="pergola",
        categorie_erp="WRK",
        primitive_geometrique="polygone",
        geometrie={"type": "polygone", "points": [[0.8, 4.2], [2.8, 4.2], [2.8, 6], [0.8, 6]], "rayon_angles": 0},
        attributs={"hauteur_m": 2.2},
        nom="Pergola",
    )
    chemin = ajouter(
        type_catalogue="chemin",
        categorie_erp="WRK",
        primitive_geometrique="ligne",
        geometrie={"type": "ligne", "points": [[2, 2.8], [6, 5.2], [10.5, 6], [13, 5]], "mode": "courbe"},
        attributs={"revetement": "paillage", "largeur_m": 1.2},
        nom="Chemin de la guilde",
    )

    # Topologie de démonstration : deux courbes de niveau (le calque « vecteurs
    # de pente » en dérive des flèches), une baissière, une zone pentue en
    # cuvette et une flèche de pente.
    ajouter(
        type_catalogue="ligne_niveau",
        categorie_erp="CMP",
        primitive_geometrique="ligne",
        geometrie={"type": "ligne", "points": [[16, 1], [20, 2], [24, 4]], "mode": "courbe"},
        attributs={"altitude": 118.0},
        nom="Courbe 118 m",
    )
    ajouter(
        type_catalogue="ligne_niveau",
        categorie_erp="CMP",
        primitive_geometrique="ligne",
        geometrie={"type": "ligne", "points": [[15, 4.5], [19, 5.5], [23, 7.5]], "mode": "courbe"},
        attributs={"altitude": 116.0},
        nom="Courbe 116 m",
    )
    ajouter(
        type_catalogue="baissiere",
        categorie_erp="WRK",
        primitive_geometrique="ligne",
        geometrie={"type": "ligne", "points": [[15.5, 3], [19.5, 4], [23.5, 6]], "mode": "courbe"},
        attributs={
            "numero": 1,
            "largeur_m": 0.6,
            "profondeur_m": 0.4,
            "hauteur_bourrelet_m": 0.4,
            "trop_plein": "B",
        },
        nom="Baissière du versant",
    )
    ajouter(
        type_catalogue="zone_pentue",
        categorie_erp="CMP",
        primitive_geometrique="polygone",
        geometrie={
            "type": "polygone",
            "points": [[17, 12], [23, 12], [24, 17], [18, 18]],
            "rayon_angles": 1.2,
        },
        attributs={"pente_pct": 8, "type_pente": "cuvette", "orientation_deg": 0},
        nom="Cuvette est",
    )
    ajouter(
        type_catalogue="fleche_pente",
        categorie_erp="CMP",
        primitive_geometrique="ligne",
        geometrie={"type": "ligne", "points": [[24, 1], [26, 8]], "mode": "angulaire"},
        attributs={"pente_pct": 15},
        nom="Pente nord-est",
    )
    ajouter(
        type_catalogue="source",
        categorie_erp="CMP",
        primitive_geometrique="point",
        geometrie={"type": "point", "x": 25.5, "y": 2},
        attributs={"debit_l_min": 3, "permanente": True},
        nom="Source du talus",
    )
    ajouter(
        type_catalogue="ruisseau",
        categorie_erp="CMP",
        primitive_geometrique="ligne",
        geometrie={"type": "ligne", "points": [[25.5, 2], [24, 6], [21.5, 10], [18.5, 14]], "mode": "courbe"},
        attributs={"debit_l_min": 3, "permanent": False},
        nom="Ruisseau du talus",
    )

    # Assignation initiale des zones (confinement du point de référence).
    zones_service.verifier_toutes_appartenances(session, scenario.id)

    # Nœud ELT « Potager » regroupant guilde des trois sœurs et serre (spec 8).
    from .schemas.element import RegrouperRequest

    potager = elements_service.regrouper(
        session,
        scenario.id,
        RegrouperRequest(element_ids=[trois_soeurs.id, serre.id], nom="Potager"),
    )
    potager.attributs = {"categorie_fonctionnelle": "production vivrière", "ordre_grandeur": "~20 m²"}

    # Flux (spec 7) : compost, nourriture (via le chemin), paillage.
    session.add_all(
        [
            Flux(
                scenario_id=scenario.id,
                type_flux_id="compost",
                source_id=poulailler.id,
                destination_id=pommier.id,
                quantite_valeur=20,
                quantite_unite="kg",
                frequence_valeur=1,
                frequence_periode="semaine",
                temps_travail_valeur=0.5,
                temps_travail_periode="semaine",
            ),
            Flux(
                scenario_id=scenario.id,
                type_flux_id="nourriture",
                source_id=pommier.id,
                destination_id=maison.id,
                chemin_id=chemin.id,
                quantite_valeur=2,
                quantite_unite="kg",
                frequence_valeur=3,
                frequence_periode="semaine",
                temps_travail_valeur=1,
                temps_travail_periode="semaine",
            ),
            Flux(
                scenario_id=scenario.id,
                type_flux_libre="broyat de taille",
                source_id=trois_soeurs.id,
                destination_id=pommier.id,
                frequence_valeur=2,
                frequence_periode="saison",
            ),
        ]
    )

    # Capture terrain simulée (mock PermaGuild) déplaçant la guilde du pommier
    # hors de sa zone : produit un signalement de divergence (spec 6.1, 6.3).
    elements_service.ajouter_capture_terrain(
        session,
        pommier.id,
        CaptureTerrainCreate(
            geometrie=GeometrieCercle(type="cercle", centre_x=8.8, centre_y=5.2, rayon=2.4),
            source="permaguild",
        ),
    )

    # Un rendement manuel déjà enregistré (spec 6.4).
    session.add(
        RendementSnapshot(
            element_id=pommier.id,
            valeur=35,
            unite="kg/an",
            methode="manuel",
            parametres_utilises={},
        )
    )

    # Annotation de démonstration (markdown) ancrée à la guilde du pommier.
    session.add(
        Annotation(
            scenario_id=scenario.id,
            element_id=pommier.id,
            texte=(
                "### Guilde du pommier\n\n"
                "- Porte-greffe **MM106**\n"
                "- Compagnes : consoude, capucine\n"
                "- Récolte : *septembre*"
            ),
            offset_x=4,
            offset_y=-3.5,
        )
    )

    session.commit()
