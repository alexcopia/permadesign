"""Baissières automatiques d'une zone : tracé (trace_baissieres) sur le relief du
design, puis remplacement de celles de la zone."""

import shapely
from sqlalchemy.orm import Session

from ..models import Element, Scenario, Terrain
from ..schemas.element import ElementCreate
from . import avancement, baissieres, trace_baissieres
from . import elements as elements_service
from .erreurs import ConflitError, ValidationMetierError
from .modele_terrain import LINEAIRES, TERRASSEMENT, Patch, calculer_element, forme_locale, ouvrages, surface
from .reperes import decimales_grille, local_vers_grille

# Ce qu'une baissière ne traverse pas, outre les ouvrages déjà creusés.
EMPRISES = {"mare", "serre", "poulailler"}
BAISSIERES_MAX = 600


def terrassements(scenario: Scenario) -> list[Patch]:
    """Modelé des terrassements du scénario : un nouveau sol, à la différence des
    autres ouvrages, que les baissières contournent."""
    terrain = scenario.terrain
    patchs: list[Patch] = []
    if terrain.mnt is None:
        return patchs
    for element in ouvrages(scenario):
        if element.type_catalogue == TERRASSEMENT:
            patch = calculer_element(element, terrain, terrain.mnt, patchs)
            if patch is not None:
                patchs.append(patch)
    return patchs


def _obstacles(zone: Element, terrain: Terrain):
    formes = []
    for element in zone.scenario.elements:
        slug = element.type_catalogue
        if element.parent_id == zone.id or slug == TERRASSEMENT:
            continue
        forme = forme_locale(element.geometrie, terrain)
        if (slug in EMPRISES and forme.geom_type != "Point") or slug in LINEAIRES:
            formes.append(forme)
    return shapely.union_all(formes) if formes else None


def generer(session: Session, zone_id: int, ecraser_retouches: bool) -> dict:
    """(Re)trace les baissières de la zone. Celles d'avant sont supprimées, donc
    restaurables : l'appelant peut annuler en supprimant les nouvelles."""
    zone = elements_service.obtenir_element(session, zone_id)
    if zone.type_catalogue != baissieres.ZONE_BAISSIERES or zone.scenario is None:
        raise ValidationMetierError("Seule une zone de baissières peut être tracée automatiquement")
    anciennes = baissieres.de_la_zone(session, zone)
    nb_retouchees = sum(baissieres.retouchee(e) for e in anciennes)
    if nb_retouchees and not ecraser_retouches:
        raise ConflitError(f"{nb_retouchees} baissière(s) retouchée(s) à la main seraient remplacées")

    terrain = zone.scenario.terrain
    mnt = terrain.mnt
    attributs = dict(zone.attributs or {})
    patchs = terrassements(zone.scenario)
    contour = forme_locale(zone.geometrie, terrain)
    try:
        with avancement.suivre(zone.scenario_id, avancement.TRACE, surface_m2=contour.area) as suivi:
            resultat = trace_baissieres.tracer(
                contour,
                None if mnt is None else lambda est, nord: surface(mnt, patchs, est, nord),
                attributs.get("largeur_m") or 1.0,
                obstacles=_obstacles(zone, terrain),
                denivele=attributs.get("denivele_m") or None,
                pente_pct=attributs.get("pente_pct") or 0.0,
                espacement=attributs.get("espacement_m") or None,
                suivi=suivi,
            )
    except trace_baissieres.TropDeNiveaux as exc:
        raise ValidationMetierError(
            f"Dénivelé trop petit pour cette zone : il faudrait {exc.args[0]} niveaux de baissières"
        ) from exc
    except trace_baissieres.ZoneTropGrande as exc:
        raise ValidationMetierError("Zone trop grande pour être tracée d'un coup : partagez-la en plusieurs zones") from exc
    if len(resultat.traces) > BAISSIERES_MAX:
        raise ValidationMetierError("Trop de baissières : augmentez l'écart entre elles ou réduisez la zone")

    supprimees = [e.id for e in anciennes]
    for id_ in supprimees:
        elements_service.supprimer_element(session, id_)
    session.expire(zone.scenario, ["elements"])
    creees = []
    decimales = decimales_grille(terrain.taille_cellule_m)
    for trace in resultat.traces:
        points = [
            [round(c, decimales) for c in local_vers_grille(float(e), float(n), terrain.taille_cellule_m, terrain.rotation_deg)]
            for e, n in trace.points
        ]
        element = elements_service.creer_element(
            session,
            zone.scenario_id,
            ElementCreate(
                type_catalogue=baissieres.BAISSIERE,
                primitive_geometrique="ligne",
                geometrie={"type": "ligne", "points": points, "mode": "courbe"},
                attributs={
                    **{c: attributs[c] for c in baissieres.DIMENSIONS if attributs.get(c) is not None},
                    "trop_plein": trace.trop_plein,
                },
                parent_id=zone.id,
            ),
        )
        baissieres.signer(element)
        creees.append(element.id)

    # Le dénivelé retenu devient le réglage de la zone ; sans relief, l'espacement.
    if resultat.denivele_m is not None:
        attributs["denivele_m"] = resultat.denivele_m
    else:
        attributs["espacement_m"] = resultat.espacement_m
    attributs["pente_terrain_pct"] = None if resultat.pente_pct is None else round(resultat.pente_pct, 2)
    zone.attributs = attributs
    session.flush()
    return {
        "creees": creees,
        "supprimees": supprimees,
        "attributs": attributs,
        "suit_le_relief": resultat.denivele_m is not None,
    }
