"""Baissières (spec 6.6) : repères, dimensions par défaut, trop-plein.

Chaque baissière porte un numéro, unique dans son scénario, dont découlent ses
repères de piquetage : BSn (la baissière), KPn (son point clé), KL(2n−1) et KL(2n)
(ses extrémités A et B, dans le sens du tracé).
"""

import hashlib
import json
import math

import numpy as np
import shapely
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Element, Scenario, Terrain
from .mnt import TAILLE_GRILLE_DEFAUT
from .modele_terrain import ZONE_BAISSIERES, forme_locale, surface

BAISSIERE = "baissiere"

# Dimensions que la zone transmet à ses baissières.
DIMENSIONS = ("largeur_m", "profondeur_m", "hauteur_bourrelet_m", "largeur_trop_plein_m")
# Hypothèses du dimensionnement (spec 6.7). Vide : celle de la zone, sinon estimée.
HYPOTHESES = (
    "occupation",
    "type_sol",
    "infiltration_mm_h",
    "surface_alimentation_m2",
    "formule_tc",
    "duree_pluie_min",
    "region_pluie",
    "montana_a10",
    "montana_b10",
    "montana_a100",
    "montana_b100",
)
# Ce qu'une retouche à la main change (cf. signature).
RETOUCHABLES = (*DIMENSIONS, "trop_plein", *HYPOTHESES)

# Dimensions usuelles, du petit jardin (≤ 1 000 m²) au grand terrain (≥ 1 ha).
LARGEUR_M = (0.6, 1.5)
PROFONDEUR_M = (0.3, 0.5)
AIRE_REPERE_M2 = (1_000.0, 10_000.0)
PAS_DIMENSION_M = 0.05


def aire_terrain_m2(terrain: Terrain) -> float:
    if terrain.contour and len(terrain.contour) >= 3:
        aire = shapely.Polygon([(p[0], p[1]) for p in terrain.contour]).area
    else:
        aire = TAILLE_GRILLE_DEFAUT**2
    return aire * terrain.taille_cellule_m**2


def dimensions_par_defaut(terrain: Terrain) -> dict[str, float]:
    """Largeur et profondeur, croissant avec la taille du terrain."""
    petit, grand = AIRE_REPERE_M2
    aire = min(max(aire_terrain_m2(terrain), petit), grand)
    t = math.log(aire / petit) / math.log(grand / petit)

    def valeur(bornes: tuple[float, float]) -> float:
        return round(round((bornes[0] + t * (bornes[1] - bornes[0])) / PAS_DIMENSION_M) * PAS_DIMENSION_M, 2)

    return {"largeur_m": valeur(LARGEUR_M), "profondeur_m": valeur(PROFONDEUR_M)}


def numero_de(attributs: dict | None) -> int | None:
    valeur = (attributs or {}).get("numero")
    return int(valeur) if isinstance(valeur, (int, float)) and valeur >= 1 else None


def _numeros_pris(session: Session, scenario_id: int, sauf: int | None) -> set[int]:
    lignes = session.execute(
        select(Element.id, Element.attributs).where(
            Element.scenario_id == scenario_id, Element.type_catalogue == BAISSIERE
        )
    )
    return {n for id_, attributs in lignes if id_ != sauf and (n := numero_de(attributs)) is not None}


def numeroter(session: Session, element: Element) -> None:
    """Garde le numéro de la baissière s'il est libre, sinon lui donne le premier
    qui l'est."""
    pris = _numeros_pris(session, element.scenario_id, element.id)
    numero = numero_de(element.attributs)
    if numero is None or numero in pris:
        numero = next(n for n in range(1, len(pris) + 2) if n not in pris)
        element.attributs = {**(element.attributs or {}), "numero": numero}


def _bout_le_plus_bas(element: Element, terrain: Terrain) -> str:
    """Extrémité (A ou B) la plus basse sur le relief initial ; B sans relief."""
    ligne = forme_locale(element.geometrie, terrain)
    if terrain.mnt is None or ligne.length == 0:
        return "B"
    points = shapely.get_coordinates(shapely.line_interpolate_point(ligne, np.linspace(0, 1, 25), normalized=True))
    z = surface(terrain.mnt, [], points[:, 0], points[:, 1])
    return "A" if z[:5].mean() < z[-5:].mean() else "B"


def completer(session: Session, element: Element) -> None:
    """À la création : dimensions par défaut non précisées, trop-plein, numéro."""
    if element.scenario_id is None or element.type_catalogue not in (BAISSIERE, ZONE_BAISSIERES):
        return
    terrain = session.get(Scenario, element.scenario_id).terrain
    precises = {c: v for c, v in (element.attributs or {}).items() if v is not None}
    dimensions = dimensions_par_defaut(terrain)
    # Bourrelet aussi haut que le creux est profond, y compris s'il est précisé.
    dimensions["hauteur_bourrelet_m"] = precises.get("profondeur_m", dimensions["profondeur_m"])
    element.attributs = {**dimensions, **precises}
    if element.type_catalogue == ZONE_BAISSIERES:
        element.nom = element.nom or "Baissières"
        return
    if "trop_plein" not in precises:
        element.attributs = {**element.attributs, "trop_plein": _bout_le_plus_bas(element, terrain)}
    numeroter(session, element)


# --- Baissières d'une zone ----------------------------------------------------


def signature(geometrie: dict, attributs: dict) -> str:
    """Empreinte d'une baissière générée : elle ne correspond plus si on la
    retouche, et de nouveau si l'on annule la retouche."""
    contenu = [geometrie["points"], geometrie.get("mode"), [attributs.get(c) for c in RETOUCHABLES]]
    return hashlib.sha256(json.dumps(contenu).encode()).hexdigest()[:16]


def signer(element: Element) -> None:
    element.attributs = {**element.attributs, "signature": signature(element.geometrie, element.attributs)}


def retouchee(element: Element) -> bool:
    attributs = element.attributs or {}
    return attributs.get("signature") != signature(element.geometrie, attributs)


def de_la_zone(session: Session, zone: Element) -> list[Element]:
    return list(
        session.scalars(
            select(Element)
            .where(Element.parent_id == zone.id, Element.type_catalogue == BAISSIERE)
            .order_by(Element.id)
        )
    )


def propager_dimensions(session: Session, zone: Element, avant: dict) -> None:
    """Une dimension changée sur la zone passe à ses baissières, sauf à celles qui
    en ont reçu une autre à la main."""
    apres = zone.attributs or {}
    changees = [c for c in DIMENSIONS if avant.get(c) != apres.get(c)]
    if not changees:
        return
    for element in de_la_zone(session, zone):
        attributs = dict(element.attributs or {})
        intacte = not retouchee(element)
        attributs.update({c: apres.get(c) for c in changees if attributs.get(c) == avant.get(c)})
        element.attributs = attributs
        if intacte:
            signer(element)
