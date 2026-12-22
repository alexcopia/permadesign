"""Formules d'hydrologie des petits bassins versants ruraux (spec 6.7). Pur.

Sources : guide technique « Assainissement routier » (Sétra, 2006) pour la méthode
rationnelle, les coefficients de ruissellement et leur passage à la centennale ;
supports « hydraulique douce » de l'AREAS pour les temps de concentration ;
instruction technique de 1977 pour les pluies décennales par région ; « TR-55 »
(USDA, 1986) pour les « curve numbers ». Ce sont des ordres de grandeur de pré-dimensionnement : chaque hypothèse est modifiable.
"""

import math
from dataclasses import dataclass

SOLS = ("Sableux", "Crayeux", "Limono-argileux", "Argileux compact")
FORMULES = ("Cemagref", "Giandotti", "Kirpich", "Mockus", "Passini", "Turazza", "Ventura")
REGIONS = ("I", "II", "III")

# --- Ruissellement --------------------------------------------------------------

# Pluie décennale : couverture → pente < 5 %, < 10 %, au-delà → sable grossier,
# limoneux, argileux.
# - Boisé, prairie, cultures sarclées : « bois », « pâturage » et « culture » du
#   tableau 1 du Sétra.
# - Autres cultures : le Sétra ne les distingue pas. 0,7 × les sarclées, rapport moyen
#   des mesures de l'AREAS en Seine-Maritime (sur 2 à 10 % de pente : 18/25, 23/32,
#   10/18, 18/25, 8/11, 10/15), sans descendre sous la prairie.
# - Semi-perméable : 0,5, accotement en grave non traitée du Sétra et terre battue du
#   guide wallon des ouvrages de rétention (2017), sans descendre sous la prairie.
# - Imperméable : 1, chaussées et parties revêtues du Sétra.
_RUISSELLEMENT = {
    "Boisé": ((0.10, 0.30, 0.40), (0.25, 0.35, 0.50), (0.30, 0.50, 0.60)),
    "Prairie": ((0.10, 0.30, 0.40), (0.15, 0.36, 0.55), (0.22, 0.42, 0.60)),
    "Autres cultures": ((0.21, 0.35, 0.42), (0.28, 0.42, 0.55), (0.36, 0.50, 0.60)),
    "Cultures sarclées": ((0.30, 0.50, 0.60), (0.40, 0.60, 0.70), (0.52, 0.72, 0.82)),
    "Semi-perméable": ((0.50, 0.50, 0.50), (0.50, 0.50, 0.55), (0.50, 0.50, 0.60)),
    "Imperméable": ((1.0, 1.0, 1.0), (1.0, 1.0, 1.0), (1.0, 1.0, 1.0)),
}
RUISSELLEMENT_MAX = 0.8


def coefficient_decennal(couverture: str, sol: str, pente_pct: float) -> float:
    sable, limon, argile = _RUISSELLEMENT[couverture][0 if pente_pct < 5 else 1 if pente_pct < 10 else 2]
    # La craie n'est pas dans le tableau : entre le sable et le limon.
    return {"Sableux": sable, "Crayeux": (sable + limon) / 2, "Limono-argileux": limon, "Argileux compact": argile}[sol]


def _retention(c10: float) -> float:
    """Rétention initiale du sol, en part de la pluie journalière décennale."""
    return max(0.0, 1 - c10 / RUISSELLEMENT_MAX)


def coefficient_rare(c10: float, rapport_pluie: float) -> float:
    """Pour une pluie `rapport_pluie` fois plus forte que la décennale : le sol
    retient la même hauteur d'eau, le reste ruisselle davantage."""
    if c10 >= RUISSELLEMENT_MAX:
        return c10
    return RUISSELLEMENT_MAX * (1 - _retention(c10) / rapport_pluie)


# --- Temps de concentration ------------------------------------------------------

# Au-dessous, les coefficients de Montana ne valent plus.
TC_MIN_MIN = 6.0
PENTE_MIN = 0.003

# « Curve number » (TR-55, tables 2-2a à c), en bon état : bois, pâturage, céréales et
# cultures en rangs sans courbes de niveau, chemin de gravier, surface revêtue ;
# groupes hydrologiques A, B, C, D.
_CURVE_NUMBER = {
    "Boisé": (30, 55, 70, 77),
    "Prairie": (39, 61, 74, 80),
    "Autres cultures": (63, 75, 83, 87),
    "Cultures sarclées": (67, 78, 85, 89),
    "Semi-perméable": (76, 85, 89, 91),
    "Imperméable": (98, 98, 98, 98),
}


def curve_number(couverture: str, sol: str) -> float:
    return _CURVE_NUMBER[couverture][SOLS.index(sol)]


@dataclass
class Bassin:
    surface_m2: float
    longueur_m: float  # plus long chemin de l'eau
    pente: float  # le long de ce chemin, m/m


def temps_de_concentration(formule: str, bassin: Bassin, cn: float) -> float:
    """En minutes. `cn` : « curve number » moyen du bassin."""
    km2 = bassin.surface_m2 / 1e6
    km = bassin.longueur_m / 1000
    pente = max(bassin.pente, PENTE_MIN)
    if formule == "Cemagref":
        return math.exp(0.375 * math.log(km2) + 3.729)
    if formule == "Giandotti":
        return 60 * (4 * math.sqrt(km2) + 1.5 * km) / (0.8 * math.sqrt(pente * bassin.longueur_m))
    if formule == "Kirpich":
        return 0.0195 * (bassin.longueur_m / math.sqrt(pente)) ** 0.77
    if formule == "Mockus":
        pieds = bassin.longueur_m / 0.3048
        return 60 * pieds**0.8 * (1000 / cn - 9) ** 0.7 / (1140 * math.sqrt(100 * pente))
    if formule == "Passini":
        return 60 * 0.108 * (km2 * km) ** (1 / 3) / math.sqrt(pente)
    if formule == "Turazza":
        return 65.1 * math.sqrt(km2)
    if formule == "Ventura":
        return 60 * 0.127 * math.sqrt(km2 / pente)
    raise ValueError(formule)


def formule_conseillee(bassin: Bassin) -> tuple[str, str]:
    """Formule adaptée au bassin, et pourquoi."""
    km2 = bassin.surface_m2 / 1e6
    if km2 > 40:
        return "Passini", "bassin de plus de 40 km²"
    if km2 > 10:
        return "Ventura", "bassin de 10 à 40 km²"
    if km2 > 1:
        return "Giandotti", "bassin de 1 à 10 km²"
    if bassin.pente >= 0.03:
        return "Kirpich", "petit bassin rural en pente (3 % et plus)"
    return "Cemagref", "petit bassin rural peu pentu, à réponse rapide"


def temps_rare(tc10: float, c10: float, rapport_pluie: float) -> float:
    """Une pluie plus forte que la décennale se concentre plus vite (Sétra)."""
    p0 = _retention(c10)
    return tc10 * ((rapport_pluie - p0) / (1 - p0)) ** -0.23


# --- Pluie -------------------------------------------------------------------------

# Coefficients de Montana de la pluie décennale, i = a·t^(−b), en mm/min et minutes,
# pour une pluie d'au plus 2 h (instruction technique de 1977).
MONTANA_10 = {"I": (5.9, 0.59), "II": (6.7, 0.55), "III": (6.1, 0.44)}
DUREE_VALIDE_MIN = 120.0
# Rapport à la pluie décennale : centennale (1,4 à 1,5 aux stations de l'exemple du
# Sétra) et courante, qui revient tous les 2 ans.
RAPPORT_CENTENNAL = 1.5
RAPPORT_COURANT = 0.6

REGION_PAR_CLIMAT = {
    "Méditerranéen": "III",
    "Océanique aquitain": "II",
    "Semi-continental": "II",
    "Montagnard": "II",
    "Océanique franc": "I",
    "Océanique altéré": "I",
}

MOIS = ("janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc.")


@dataclass
class Saison:
    mm_par_mois: float
    mois: str  # ex. « juin – août »


def saisons(mensuelles_mm: list[float]) -> tuple[Saison, Saison]:
    """Les trois mois de suite les plus secs, et les plus humides."""
    totaux = [sum(mensuelles_mm[(m + k) % 12] for k in range(3)) for m in range(12)]

    def saison(m: int) -> Saison:
        return Saison(totaux[m] / 3, f"{MOIS[m]} – {MOIS[(m + 2) % 12]}")

    return saison(min(range(12), key=totaux.__getitem__)), saison(max(range(12), key=totaux.__getitem__))


def intensite_mm_h(a: float, b: float, duree_min: float) -> float:
    return 60 * a * duree_min**-b


def hauteur_mm(a: float, b: float, duree_min: float) -> float:
    return a * duree_min ** (1 - b)


# Méthode rationnelle : au-delà, elle surestime le débit (domaine du guide Sétra).
SURFACE_MAX_RATIONNELLE_M2 = 1e6


def debit_l_s(coefficient: float, intensite: float, surface_m2: float) -> float:
    """Méthode rationnelle."""
    return coefficient * intensite * surface_m2 / 3600


# --- Baissière ----------------------------------------------------------------------

# Vitesse d'infiltration (mm/h), moitié de la perméabilité usuelle du sol pour tenir
# compte du colmatage. Un essai sur place vaut toujours mieux.
INFILTRATION_MM_H = {"Sableux": 30.0, "Crayeux": 13.0, "Limono-argileux": 3.5, "Argileux compact": 0.3}


def sol_de_texture(texture: str) -> str:
    """Type de sol, au sens du ruissellement, d'une texture pédologique."""
    return {
        "sableuse": "Sableux",
        "limono-sableuse": "Sableux",
        "argilo-calcaire": "Crayeux",
        "argileuse": "Argileux compact",
    }.get(texture, "Limono-argileux")


def debit_seuil_m3_s(lame_m: float) -> float:
    """Débit par mètre de largeur d'un déversoir à seuil épais."""
    return 1.7 * lame_m**1.5
