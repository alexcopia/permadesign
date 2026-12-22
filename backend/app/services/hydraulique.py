"""Dimensionnement des baissières d'un scénario (spec 6.7) : l'eau que chacune
reçoit, ce qu'elle retient, ce qu'elle rend à la suivante.

Rien n'est enregistré : tout découle du relief du design, du sol, de la pluie et
des hypothèses saisies sur la baissière ou sur sa zone.
"""

from collections.abc import Callable
from dataclasses import dataclass

import numpy as np
import shapely

from ..models import Element, Scenario
from . import bassins, hydrologie
from .baissieres import BAISSIERE, HYPOTHESES, numero_de
from .generation_baissieres import terrassements
from .hydrologie import Bassin
from .modele_terrain import LARGEUR_TROP_PLEIN_M, LINEAIRES, MARE, forme_locale, surface
from .trace_baissieres import ESPACEMENT_SANS_RELIEF_M, ReliefLisse, ZoneTropGrande

DUREE_DEFAUT_MIN = 120.0
# Hors des zones permacoles, ou dans une zone qui n'en dit rien.
COUVERTURE_DEFAUT = "Prairie"
ZONE_PERMACOLE = "zone_permacole"
# Sans relief, pente prise faute de mieux.
PENTE_INCONNUE_PCT = 5.0
# Part du ruissellement décennal quand le sol est sec : convention de l'outil. Une
# surface imperméable, elle, ruisselle autant.
RUISSELLEMENT_SEC = 0.5
# Pluie d'une saison rapportée à la moyenne de l'année : bornée, pour rester entre
# la pluie courante et la décennale.
RAPPORT_SAISON = (0.4, 1.6)
# Lame d'eau admise sur le seuil : la moitié du bourrelet, 15 cm au plus.
LAME_MAX_M = 0.15
PAS_AXE_M = 1.0


@dataclass
class Baissiere:
    id: int
    zone_id: int | None
    numero: int | None
    axe: shapely.LineString  # de A à B, en mètres locaux
    largeur: float
    profondeur: float
    bourrelet: float
    largeur_trop_plein: float
    trop_plein: str | None
    espacement: float
    saisies: dict

    @property
    def aire(self) -> float:
        return self.largeur * self.axe.length


@dataclass
class Donnees:
    """Entrées du calcul, détachées de la base."""

    baissieres: list[Baissiere]
    autres_ouvrages: list
    couvertures: list[tuple[str, shapely.Geometry]]  # des zones permacoles, les plus petites en dernier
    emprise: shapely.Polygon | None  # du relief ; None : non importé
    altitude: Callable | None
    pas: float
    climat_zone: str
    pluies_mensuelles_mm: list[float]
    texture: str


def rassembler(scenario: Scenario, climat, precipitations, pedologie) -> Donnees:
    terrain = scenario.terrain
    par_id = {e.id: e for e in scenario.elements}
    baissieres, autres, couvertures = [], [], []
    for element in scenario.elements:
        if element.type_catalogue == BAISSIERE:
            axe = forme_locale(element.geometrie, terrain)
            if axe.length > 0:
                baissieres.append(_lire(element, par_id.get(element.parent_id), axe))
        elif element.type_catalogue in LINEAIRES or element.type_catalogue == MARE:
            forme = forme_locale(element.geometrie, terrain)
            largeur = (element.attributs or {}).get("largeur_m") or LINEAIRES.get(element.type_catalogue, (0, 0))[0]
            autres.append(forme.buffer(largeur / 2) if largeur else forme)
        elif element.type_catalogue == ZONE_PERMACOLE and (element.attributs or {}).get("couverture_sol"):
            couvertures.append((element.attributs["couverture_sol"], forme_locale(element.geometrie, terrain)))
    # Une zone dans une autre est plus précise qu'elle.
    couvertures.sort(key=lambda c: -c[1].area)
    mnt = terrain.mnt
    emprise = altitude = None
    if mnt is not None:
        patchs = terrassements(scenario)
        est, nord = mnt.origine_est_m, mnt.origine_nord_m
        emprise = shapely.box(
            est, nord - (mnt.nb_lignes - 1) * mnt.pas_m, est + (mnt.nb_colonnes - 1) * mnt.pas_m, nord
        )

        # Lecture seule d'un relief déjà chargé : sans danger hors de la session.
        def altitude(e, n):
            return surface(mnt, patchs, e, n)

    return Donnees(
        baissieres=baissieres,
        autres_ouvrages=autres,
        couvertures=couvertures,
        emprise=emprise,
        altitude=altitude,
        pas=mnt.pas_m if mnt is not None else 1.0,
        climat_zone=climat.zone,
        pluies_mensuelles_mm=precipitations.moyennes,
        texture=pedologie.texture,
    )


def _lire(element: Element, zone: Element | None, axe: shapely.LineString) -> Baissiere:
    propres = element.attributs or {}
    de_zone = (zone.attributs or {}) if zone is not None else {}
    largeur, profondeur = LINEAIRES[BAISSIERE]
    profondeur = propres.get("profondeur_m") or profondeur
    saisies = {}
    for cle in HYPOTHESES:
        valeur = propres.get(cle) if propres.get(cle) is not None else de_zone.get(cle)
        if valeur is not None:
            saisies[cle] = valeur
    return Baissiere(
        id=element.id,
        zone_id=element.parent_id,
        numero=numero_de(propres),
        axe=axe,
        largeur=propres.get("largeur_m") or largeur,
        profondeur=profondeur,
        bourrelet=propres.get("hauteur_bourrelet_m") or profondeur,
        largeur_trop_plein=propres.get("largeur_trop_plein_m") or LARGEUR_TROP_PLEIN_M,
        trop_plein=propres.get("trop_plein"),
        espacement=de_zone.get("espacement_m") or ESPACEMENT_SANS_RELIEF_M,
        saisies=saisies,
    )


# --- Calcul ------------------------------------------------------------------------


def _capacite(b: Baissiere, relief: ReliefLisse | None) -> tuple[float, float]:
    """Volume retenu sous le seuil du trop-plein (m³), et cote de ce seuil.

    Le fond suit le terrain : là où il monte au-dessus du seuil, rien ne reste."""
    pleine = 2 / 3 * b.largeur * b.profondeur * b.axe.length
    if relief is None:
        return pleine, 0.0
    s = np.linspace(0, b.axe.length, max(int(b.axe.length / PAS_AXE_M), 8) + 1)
    z = relief.altitude(shapely.get_coordinates(shapely.line_interpolate_point(b.axe, s)))
    seuil = z[0] if b.trop_plein == "A" else z[-1] if b.trop_plein == "B" else min(z[0], z[-1])
    hauteur = np.clip(seuil - z + b.profondeur, 0, b.profondeur)
    return pleine * float(np.trapezoid((hauteur / b.profondeur) ** 1.5, s)) / b.axe.length, float(seuil)


def _destinations(baissieres: list[Baissiere], relief: ReliefLisse | None) -> dict[int, int | None]:
    vers: dict[int, int | None] = {}
    cibles = bassins.Baissieres({b.id: (b.axe, b.largeur) for b in baissieres}) if baissieres else None
    for b in baissieres:
        if b.trop_plein is None:
            vers[b.id] = None
        elif relief is not None:
            sortie = b.axe.coords[0 if b.trop_plein == "A" else -1]
            vers[b.id] = bassins.suivante(relief, sortie[:2], cibles, b.id)
        else:
            # Parallèles d'une même zone : la suivante par le numéro.
            vers[b.id] = next(
                (
                    a.id
                    for a in baissieres
                    if b.zone_id is not None and a.zone_id == b.zone_id and b.numero and a.numero == b.numero + 1
                ),
                None,
            )
    return vers


def _couvertures(
    b: Baissiere, donnees: Donnees, releve: bassins.BassinReleve | None
) -> list[tuple[str, float, bool]]:
    """Couvertures du bassin, la plus étendue d'abord : nom, part, supposée ou non."""
    if saisie := b.saisies.get("occupation"):
        return [(saisie, 1.0, False)]
    if releve is not None:
        parts = releve.couvertures
    else:
        # Bassin inconnu : ce que la baissière traverse.
        parts, reste = {}, b.axe
        for nom, forme in reversed(donnees.couvertures):
            parts[nom] = parts.get(nom, 0.0) + reste.intersection(forme).length / b.axe.length
            reste = reste.difference(forme)
        parts[None] = reste.length / b.axe.length
    trouvees = sorted(((nom, part) for nom, part in parts.items() if part > 1e-6), key=lambda c: -c[1])
    return [(nom or COUVERTURE_DEFAUT, part, nom is None) for nom, part in trouvees or [(None, 1.0)]]


def _hypotheses(b: Baissiere, donnees: Donnees, bassin: Bassin, couverture: str) -> tuple[dict, str | None]:
    """Valeurs saisies, complétées par des estimations ; et pourquoi cette formule."""
    h = {c: v for c, v in b.saisies.items() if c != "surface_alimentation_m2"}
    # Un seul des deux coefficients de Montana ne veut rien dire.
    for ans in (10, 100):
        paire = (f"montana_a{ans}", f"montana_b{ans}")
        if not all(h.get(c) for c in paire):
            for c in paire:
                h.pop(c, None)
    saisies = set(h)
    h.setdefault("occupation", couverture)
    h.setdefault("type_sol", hydrologie.sol_de_texture(donnees.texture))
    h.setdefault("infiltration_mm_h", hydrologie.INFILTRATION_MM_H[h["type_sol"]])
    h.setdefault("duree_pluie_min", DUREE_DEFAUT_MIN)
    h.setdefault("region_pluie", hydrologie.REGION_PAR_CLIMAT.get(donnees.climat_zone, "II"))
    a, exposant = hydrologie.MONTANA_10[h["region_pluie"]]
    h.setdefault("montana_a10", a)
    h.setdefault("montana_b10", exposant)
    h.setdefault("montana_a100", h["montana_a10"] * hydrologie.RAPPORT_CENTENNAL)
    h.setdefault("montana_b100", h["montana_b10"])
    raison = None
    if "formule_tc" not in saisies:
        h["formule_tc"], raison = hydrologie.formule_conseillee(bassin)
    h["estimees"] = sorted(set(h) - saisies)
    return h, raison


@dataclass
class _Apports:
    """Ce que reçoit une baissière de son propre bassin."""

    resultat: dict
    volumes: list[dict]
    debit_centennal: float


def _apports(b: Baissiere, donnees: Donnees, releve: bassins.BassinReleve | None, saisons) -> _Apports:
    saisie = b.saisies.get("surface_alimentation_m2")
    if releve is not None:
        surface_m2 = saisie or releve.surface_m2
        # Surface saisie : chemin allongé dans la même proportion.
        etirement = (surface_m2 / releve.surface_m2) ** 0.5 if releve.surface_m2 else 1.0
        chemin = releve.longueur_m * etirement or surface_m2**0.5
        pente_pct, pente_chemin = releve.pente_pct, releve.pente_chemin
    else:
        surface_m2 = saisie or b.espacement * b.axe.length
        chemin = surface_m2 / b.axe.length
        pente_pct, pente_chemin = PENTE_INCONNUE_PCT, PENTE_INCONNUE_PCT / 100
    # Il pleut aussi dans la baissière.
    totale = surface_m2 + b.aire
    bassin = Bassin(totale, chemin + b.largeur, pente_chemin)
    parts = _couvertures(b, donnees, releve)
    h, raison = _hypotheses(b, donnees, bassin, parts[0][0])
    couvertures = [
        {
            "couverture": nom,
            "part": part,
            "coefficient": hydrologie.coefficient_decennal(nom, h["type_sol"], pente_pct),
            "supposee": supposee,
        }
        for nom, part, supposee in parts
    ]

    def pondere(c: float) -> float:
        return (c * surface_m2 + b.aire) / totale

    # Moyennes pondérées par la surface (Sétra, annexe 4.1.2 ; TR-55).
    c10 = sum(c["part"] * c["coefficient"] for c in couvertures)
    c_sec = sum(
        c["part"] * c["coefficient"] * (1 if c["couverture"] == "Imperméable" else RUISSELLEMENT_SEC)
        for c in couvertures
    )
    cn = sum(c["part"] * hydrologie.curve_number(c["couverture"], h["type_sol"]) for c in couvertures)
    a10, b10, a100, b100 = (h[f"montana_{c}"] for c in ("a10", "b10", "a100", "b100"))
    formules = [
        {"nom": f, "minutes": hydrologie.temps_de_concentration(f, bassin, cn)}
        for f in hydrologie.FORMULES
    ]
    calcule = next(f["minutes"] for f in formules if f["nom"] == h["formule_tc"])
    tc = max(calcule, hydrologie.TC_MIN_MIN)
    duree = h["duree_pluie_min"]
    rapport = max(1.0, hydrologie.hauteur_mm(a100, b100, duree) / hydrologie.hauteur_mm(a10, b10, duree))
    c100 = hydrologie.coefficient_rare(c10, rapport)
    tc100 = max(hydrologie.temps_rare(calcule, c10, rapport), hydrologie.TC_MIN_MIN)
    i10 = hydrologie.intensite_mm_h(a10, b10, tc)
    moyenne = sum(donnees.pluies_mensuelles_mm) / 12

    def saison(s: hydrologie.Saison) -> float:
        relatif = s.mm_par_mois / moyenne if moyenne else 1.0
        return hydrologie.RAPPORT_COURANT * min(max(relatif, RAPPORT_SAISON[0]), RAPPORT_SAISON[1]) * i10

    seche, humide = saisons
    pluies = [
        ("seche", saison(seche), c_sec),
        ("humide", saison(humide), c10),
        ("decennale", i10, c10),
        ("centennale", hydrologie.intensite_mm_h(a100, b100, tc100), c100),
    ]
    debits = [
        {
            "pluie": nom,
            "intensite_mm_h": i,
            "coefficient": pondere(c),
            "debit_l_s": hydrologie.debit_l_s(pondere(c), i, totale),
        }
        for nom, i, c in pluies
    ]
    volumes = []
    for ans, a, exposant, c in ((10, a10, b10, c10), (100, a100, b100, c100)):
        mm = hydrologie.hauteur_mm(a, exposant, duree)
        volumes.append({"retour_ans": ans, "pluie_mm": mm, "ruissele_m3": pondere(c) * totale * mm / 1000})
    return _Apports(
        resultat={
            "element_id": b.id,
            "surface_alimentation_m2": totale,
            "origine_surface": "saisie" if saisie else "relief" if releve is not None else "espacement",
            "hors_domaine": totale > hydrologie.SURFACE_MAX_RATIONNELLE_M2,
            "bassin_tronque": bool(releve and releve.tronque and not saisie),
            "pente_pct": pente_pct,
            "chemin_m": bassin.longueur_m,
            "temps_concentration_min": tc,
            "raison_formule": raison,
            "formules": formules,
            "hypotheses": h,
            "couvertures": couvertures,
            "debits": debits,
        },
        volumes=volumes,
        debit_centennal=debits[-1]["debit_l_s"],
    )


def calculer(donnees: Donnees) -> dict:
    """Pur (hors lecture du relief) et un peu long : à lancer hors de la boucle."""
    liste = donnees.baissieres
    sol = releves = None
    if liste and donnees.altitude is not None:
        autour = shapely.box(*shapely.total_bounds([b.axe for b in liste]))
        relief = bassins.relief_lisse(donnees.emprise, donnees.altitude, donnees.pas, autour)
        releves = bassins.bassins(
            relief, {b.id: (b.axe, b.largeur) for b in liste}, donnees.autres_ouvrages, donnees.couvertures
        )
        # Le fond et le trop-plein se jugent sur le sol du tracé, au mètre près.
        try:
            sol = ReliefLisse(autour, donnees.altitude, marge=bassins.DESCENTE_MAX_M)
        except ZoneTropGrande:
            sol = relief
    saisons = hydrologie.saisons(donnees.pluies_mensuelles_mm)
    capacites = {b.id: _capacite(b, sol) for b in liste}
    vers = _destinations(liste, sol)
    # De haut en bas : une baissière n'est traitée qu'une fois servies celles qui
    # s'y déversent. Sans relief, par numéro.
    ordre = sorted(liste, key=lambda b: (-capacites[b.id][1], b.numero or 0, b.id))
    rang = {b.id: r for r, b in enumerate(ordre)}
    recu = {b.id: [0.0, 0.0] for b in liste}
    debit_recu = {b.id: 0.0 for b in liste}
    resultats = []
    for b in ordre:
        apports = _apports(b, donnees, releves[b.id] if releves else None, saisons)
        capacite, _ = capacites[b.id]
        h = apports.resultat["hypotheses"]
        infiltrable = h["infiltration_mm_h"] / 1000 * b.aire * h["duree_pluie_min"] / 60
        cible = vers[b.id] if vers[b.id] is not None and rang[vers[b.id]] > rang[b.id] else None
        for k, volume in enumerate(apports.volumes):
            total = volume["ruissele_m3"] + recu[b.id][k]
            volume["recu_m3"] = recu[b.id][k]
            volume["infiltre_m3"] = min(total, infiltrable)
            volume["excedent_m3"] = max(0.0, total - volume["infiltre_m3"] - capacite)
            if cible is not None:
                recu[cible][k] += volume["excedent_m3"]
        # Débit du seuil : baissière déjà pleine, rien n'est écrêté.
        debit = apports.debit_centennal + debit_recu[b.id]
        if cible is not None and apports.volumes[1]["excedent_m3"] > 0:
            debit_recu[cible] += debit
        lame = min(LAME_MAX_M, b.bourrelet / 2)
        decennal = apports.volumes[0]
        besoin = decennal["ruissele_m3"] + decennal["recu_m3"] - decennal["infiltre_m3"]
        resultats.append(
            {
                **apports.resultat,
                "volumes": apports.volumes,
                "capacite_m3": capacite,
                "vidange_h": 1000 * capacite / (h["infiltration_mm_h"] * b.aire) if h["infiltration_mm_h"] else None,
                "profondeur_decennale_m": b.profondeur * besoin / capacite if capacite else None,
                "vers_id": cible,
                "debit_trop_plein_l_s": debit,
                "largeur_trop_plein_conseillee_m": debit / 1000 / hydrologie.debit_seuil_m3_s(lame),
                "largeur_trop_plein_m": b.largeur_trop_plein,
            }
        )
    seche, humide = saisons
    return {
        "relief": sol is not None,
        "precipitations_mm": sum(donnees.pluies_mensuelles_mm),
        "saison_seche": seche.__dict__,
        "saison_humide": humide.__dict__,
        "baissieres": resultats,
    }
