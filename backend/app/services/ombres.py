"""Ombres portées par le relief et les grands bâtiments d'un territoire (spec 15.5).

Zones à l'ombre pendant au moins une part donnée du jour, un jour type de la saison
(solstice ou équinoxe). Le soleil est suivi d'heure en heure ; une maille est à l'ombre
si, dans sa direction, le relief dépasse le rayon qui la relie au soleil. Position du
soleil : formules usuelles de la déclinaison et de l'angle horaire, en heure solaire.

Limites : le relief au-delà de la marge importée autour du territoire est ignoré, la
végétation aussi (relief du sol nu).
"""

import math

import numpy as np
import shapely
from sqlalchemy.orm import Session

from ..models import Element, Scenario
from ..schemas.element import ElementCreate
from . import elements as elements_service
from .erreurs import ValidationMetierError
from .mnt import altitudes
from .modele_terrain import echantillonner, forme_locale
from .reperes import local_vers_grille
from .terrains_integres import contour_grille, en_geometrie

OMBRE_PORTEE = "ombre_portee"
GRAND_BATIMENT = "grand_batiment"
DECLINAISONS = {"Hiver": -23.44, "Équinoxe": 0.0, "Été": 23.44}
# Soleil trop bas pour compter : tout est à l'ombre du moindre relief.
HAUTEUR_MIN_DEG = 5.0
MAILLES_MAX = 250_000
# Écart sous lequel un relief ne masque pas le soleil : bruit du modèle de terrain.
TOLERANCE_M = 0.3
# Ombres gardées : au moins cette part du territoire, et ce nombre de mailles.
PART_MIN, NB_MAILLES_MIN = 0.0005, 9
OMBRES_MAX = 60


def positions_soleil(latitude: float, saison: str) -> list[tuple[float, float, float]]:
    """(est, nord, tangente de la hauteur) du soleil, d'heure en heure, au-dessus de
    `HAUTEUR_MIN_DEG`."""
    phi, delta = math.radians(latitude), math.radians(DECLINAISONS[saison])
    positions = []
    for heure in range(-11, 12):  # depuis midi
        h = math.radians(15 * heure)
        sinus = math.sin(phi) * math.sin(delta) + math.cos(phi) * math.cos(delta) * math.cos(h)
        hauteur = math.asin(sinus)
        if math.degrees(hauteur) < HAUTEUR_MIN_DEG:
            continue
        est = -math.cos(delta) * math.sin(h)
        nord = math.sin(delta) * math.cos(phi) - math.cos(delta) * math.cos(h) * math.sin(phi)
        norme = math.hypot(est, nord)
        # Au zénith (sous les tropiques), aucune ombre : direction indifférente.
        positions.append((est / norme, nord / norme, math.tan(hauteur)) if norme > 1e-9 else (0.0, 1.0, math.inf))
    return positions


def _decaler(z: np.ndarray, di: float, dj: float) -> np.ndarray:
    """z(i + di, j + dj), bilinéaire ; très bas hors de la grille."""
    h, w = z.shape
    marge = 2
    grand = np.pad(z, marge, constant_values=-1e6)
    fi = np.clip(np.arange(h) + di + marge, 0, h + 2 * marge - 1.001)
    fj = np.clip(np.arange(w) + dj + marge, 0, w + 2 * marge - 1.001)
    i0, j0 = fi.astype(int), fj.astype(int)
    ti, tj = (fi - i0)[:, None], (fj - j0)[None, :]
    haut = grand[np.ix_(i0, j0)] * (1 - tj) + grand[np.ix_(i0, j0 + 1)] * tj
    bas = grand[np.ix_(i0 + 1, j0)] * (1 - tj) + grand[np.ix_(i0 + 1, j0 + 1)] * tj
    return haut * (1 - ti) + bas * ti


def a_l_ombre(z: np.ndarray, pas: float, est: float, nord: float, tangente: float) -> np.ndarray:
    """Mailles masquées du soleil. Ligne 0 au nord. `horizon` cumule le plus haut relief
    vers le soleil, ramené à la hauteur du rayon ; sa portée double à chaque tour."""
    if not math.isfinite(tangente):
        return np.zeros(z.shape, dtype=bool)
    chute = pas * tangente
    portee = 1
    horizon = _decaler(z, -nord, est) - chute
    maximum = min(max(z.shape), (z.max() - z.min()) / chute + 1)
    while portee < maximum:
        horizon = np.maximum(horizon, _decaler(horizon, -nord * portee, est * portee) - chute * portee)
        portee *= 2
    return horizon > z + TOLERANCE_M


def part_a_l_ombre(z: np.ndarray, pas: float, latitude: float, saison: str) -> np.ndarray:
    """Part du jour (0 à 1) passée à l'ombre, par maille."""
    positions = positions_soleil(latitude, saison)
    if not positions:  # nuit polaire
        return np.ones(z.shape)
    return sum(a_l_ombre(z, pas, *p).astype(float) for p in positions) / len(positions)


def _zones(masque: np.ndarray, est0: float, nord0: float, pas: float):
    """Contours des mailles retenues : bandes de chaque ligne, réunies puis adoucies."""
    bandes = []
    for i, ligne in enumerate(masque):
        bords = np.flatnonzero(np.diff(np.concatenate([[False], ligne, [False]]).astype(int)))
        nord = nord0 - i * pas
        for debut, fin in zip(bords[::2], bords[1::2]):
            bandes.append((est0 + (debut - 0.5) * pas, nord - pas / 2, est0 + (fin - 0.5) * pas, nord + pas / 2))
    if not bandes:
        return shapely.Polygon()
    reunion = shapely.union_all(shapely.box(*np.array(bandes).T))
    return reunion.buffer(pas).buffer(-2 * pas).buffer(pas).simplify(pas * 0.7)


def zones_ombragees(scenario: Scenario, saison: str, part_pct: float) -> list[shapely.Polygon]:
    """Ombres du territoire, en mètres locaux, les plus grandes d'abord."""
    terrain, mnt = scenario.terrain, scenario.terrain.mnt
    if mnt is None:
        raise ValidationMetierError("Importez d'abord le relief du territoire")
    largeur, hauteur = (mnt.nb_colonnes - 1) * mnt.pas_m, (mnt.nb_lignes - 1) * mnt.pas_m
    pas = max(mnt.pas_m, math.sqrt(largeur * hauteur / MAILLES_MAX))
    est, nord = np.meshgrid(
        mnt.origine_est_m + np.arange(int(largeur / pas) + 1) * pas,
        mnt.origine_nord_m - np.arange(int(hauteur / pas) + 1) * pas,
    )
    z = echantillonner(altitudes(mnt).astype(float), mnt.origine_est_m, mnt.origine_nord_m, mnt.pas_m, est, nord, True)
    for element in scenario.elements:
        hauteur_m = (element.attributs or {}).get("hauteur_m")
        if element.type_catalogue == GRAND_BATIMENT and hauteur_m:
            emprise = forme_locale(element.geometrie, terrain).buffer(pas / 2)
            z = np.where(shapely.contains_xy(emprise, est, nord), z + hauteur_m, z)

    masque = part_a_l_ombre(z, pas, terrain.ancrage_lat, saison) >= part_pct / 100
    limites = forme_locale(
        {"type": "polygone", "points": [list(p) for p in contour_grille(terrain).exterior.coords[:-1]]}, terrain
    )
    ombres = _zones(masque, float(est[0, 0]), float(nord[0, 0]), pas).intersection(limites)
    aire_min = max(PART_MIN * limites.area, NB_MAILLES_MIN * pas**2)
    gardees = []
    for ombre in shapely.get_parts(ombres):
        if ombre.geom_type == "Polygon" and ombre.area >= aire_min:
            trous = [t for t in ombre.interiors if shapely.Polygon(t).area >= aire_min]
            gardees.append(shapely.Polygon(ombre.exterior, trous))
    return sorted(gardees, key=lambda o: -o.area)[:OMBRES_MAX]


def calculer(session: Session, scenario: Scenario, saison: str, part_pct: float) -> dict:
    """Pose les ombres de la saison, à la place de celles déjà calculées pour elle. Les
    anciennes sont supprimées, donc restaurables."""
    terrain = scenario.terrain
    if terrain.echelle != "territoire":
        raise ValidationMetierError("Les ombres portées se calculent à l'échelle du territoire")
    zones = zones_ombragees(scenario, saison, part_pct)
    anciennes = [
        e.id
        for e in scenario.elements
        if e.type_catalogue == OMBRE_PORTEE
        and (e.attributs or {}).get("calculee")
        and e.attributs.get("saison") == saison
    ]
    for id_ in anciennes:
        elements_service.supprimer_element(session, id_)

    def en_grille(points: np.ndarray) -> np.ndarray:
        return np.column_stack(
            local_vers_grille(points[:, 0], points[:, 1], terrain.taille_cellule_m, terrain.rotation_deg)
        )

    creees: list[Element] = []
    for zone in zones:
        element, _ = elements_service.construire_element(
            session,
            scenario.id,
            ElementCreate(
                type_catalogue=OMBRE_PORTEE,
                primitive_geometrique="polygone",
                geometrie=en_geometrie(shapely.transform(zone, en_grille), terrain),
                nom=f"Ombre ({saison.lower()})",
                attributs={"saison": saison, "part_jour_pct": part_pct, "calculee": True},
            ),
        )
        creees.append(element)
    session.flush()
    return {"creees": [e.id for e in creees], "supprimees": anciennes}
