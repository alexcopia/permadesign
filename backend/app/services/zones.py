"""Appartenance aux zones et chevauchements de zones permacoles (spec 5.3, 6.1).

Les zones sont des éléments dont le type de catalogue porte `est_zone`
('permacole' ou 'fonctionnelle'), toujours en primitive polygone.
Aucun recalcul silencieux : les divergences produisent des signalements.
"""

from dataclasses import dataclass

from pydantic import TypeAdapter
from shapely.geometry import Point, Polygon
from shapely.geometry.base import BaseGeometry
from shapely.ops import unary_union
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Element, Signalement, TypeCatalogue
from ..schemas.geometrie import Geometrie, GeometriePolygone
from .baissieres import ZONE_BAISSIERES
from .decoupe_zones import TOLERANCE, aboutables, chevauchement, imbriquee, morceaux, partager
from .erreurs import ValidationMetierError
from .geometrie import forme_shapely, point_reference

_adapter = TypeAdapter(Geometrie)


def _geo(element: Element) -> Geometrie:
    return _adapter.validate_python(element.geometrie)


def zones_du_scenario(session: Session, scenario_id: int) -> tuple[list[Element], list[Element]]:
    """(zones permacoles, zones fonctionnelles) du scénario."""
    slugs = {
        t.slug: t.est_zone
        for t in session.scalars(select(TypeCatalogue).where(TypeCatalogue.est_zone.is_not(None)))
    }
    elements = session.scalars(
        select(Element).where(
            Element.scenario_id == scenario_id, Element.type_catalogue.in_(slugs.keys())
        )
    ).all()
    permacoles = [e for e in elements if slugs[e.type_catalogue] == "permacole"]
    # Une zone de baissières ne dit pas l'usage du sol : on n'y « appartient » pas.
    fonctionnelles = [
        e for e in elements if slugs[e.type_catalogue] == "fonctionnelle" and e.type_catalogue != ZONE_BAISSIERES
    ]
    return permacoles, fonctionnelles


def calculer_appartenance(
    element: Element, permacoles: list[Element], fonctionnelles: list[Element]
) -> tuple[int | None, list[int]]:
    """Confinement spatial du point de référence, sur deux axes indépendants (spec 6.1)."""
    ref = Point(*point_reference(_geo(element)))
    zone_permacole = None
    for zone in permacoles:
        if zone.id != element.id and forme_shapely(_geo(zone)).contains(ref):
            zone_permacole = zone.id
            break
    zones_fonctionnelles = [
        zone.id
        for zone in fonctionnelles
        if zone.id != element.id and forme_shapely(_geo(zone)).contains(ref)
    ]
    return zone_permacole, zones_fonctionnelles


def _signalement_existant(session: Session, element_id: int, type_: str) -> bool:
    return (
        session.scalars(
            select(Signalement).where(
                Signalement.element_id == element_id,
                Signalement.type == type_,
                Signalement.statut == "en_attente",
            )
        ).first()
        is not None
    )


def verifier_appartenance(session: Session, element: Element) -> None:
    """Après un changement de géométrie : signale la divergence, ne réassigne pas (spec 6.1).

    À la création (aucune zone assignée), l'assignation initiale est directe.
    """
    if element.scenario_id is None:
        return  # les éléments préexistants du Terrain ne portent pas d'assignation de zone
    permacoles, fonctionnelles = zones_du_scenario(session, element.scenario_id)
    calc_permacole, calc_fonctionnelles = calculer_appartenance(element, permacoles, fonctionnelles)

    if element.zone_permacole_id is None and not element.zones_fonctionnelles_ids:
        element.zone_permacole_id = calc_permacole
        element.zones_fonctionnelles_ids = calc_fonctionnelles
        return

    divergence = (
        calc_permacole != element.zone_permacole_id
        or sorted(calc_fonctionnelles) != sorted(element.zones_fonctionnelles_ids or [])
    )
    if divergence and not _signalement_existant(session, element.id, "divergence_zone"):
        session.add(
            Signalement(
                scenario_id=element.scenario_id,
                element_id=element.id,
                type="divergence_zone",
                message=(
                    f"La géométrie de « {element.nom or element.type_catalogue} » ne correspond "
                    "plus aux zones qui lui sont assignées."
                ),
                proposition={
                    "zone_permacole_id": calc_permacole,
                    "zones_fonctionnelles_ids": calc_fonctionnelles,
                },
            )
        )


def verifier_toutes_appartenances(session: Session, scenario_id: int) -> None:
    """Après modification d'une zone : revérifie tous les éléments du scénario."""
    permacoles, fonctionnelles = zones_du_scenario(session, scenario_id)
    zone_ids = {z.id for z in permacoles} | {z.id for z in fonctionnelles}
    elements = session.scalars(select(Element).where(Element.scenario_id == scenario_id)).all()
    for element in elements:
        if element.id in zone_ids:
            continue
        verifier_appartenance(session, element)


def numero_zone(zone: Element) -> float | None:
    valeur = (zone.attributs or {}).get("numero_zone")
    return float(valeur) if valeur is not None else None


def trous_contenus(geometrie: GeometriePolygone) -> list:
    contour = Polygon(geometrie.points).buffer(TOLERANCE)
    return [trou for trou in geometrie.trous or [] if contour.contains(Polygon(trou))]


def _en_geometrie(polygone: Polygon) -> dict:
    def points(anneau) -> list:
        arrondis = [[round(x, 3), round(y, 3)] for x, y in anneau.coords[:-1]]
        return [p for i, p in enumerate(arrondis) if p != arrondis[i - 1]]  # sans sommets confondus

    trous = [points(trou) for trou in polygone.interiors if morceaux(Polygon(trou))]
    return GeometriePolygone(type="polygone", points=points(polygone.exterior), trous=trous).model_dump()


def detecter_chevauchements(session: Session, scenario_id: int, zone: Element) -> None:
    """Chevauchement entre zones permacoles numérotées : avertissement non bloquant,
    aux solutions proposées (spec 5.3)."""
    permacoles, _ = zones_du_scenario(session, scenario_id)
    forme = forme_shapely(_geo(zone))
    signales = {
        frozenset((s.proposition.get("zone_a_id"), s.proposition.get("zone_b_id")))
        for s in session.scalars(
            select(Signalement).where(
                Signalement.scenario_id == scenario_id,
                Signalement.type == "chevauchement_zones",
                Signalement.statut == "en_attente",
            )
        )
    }
    for autre in permacoles:
        if autre.id == zone.id or frozenset((zone.id, autre.id)) in signales:
            continue
        if not chevauchement(forme, forme_shapely(_geo(autre))):
            continue
        n1, n2 = numero_zone(zone), numero_zone(autre)
        session.add(
            Signalement(
                scenario_id=scenario_id,
                element_id=zone.id,
                type="chevauchement_zones",
                message=f"Les zones « {zone.nom or zone.id} » et « {autre.nom or autre.id} » se chevauchent.",
                proposition={
                    "zone_a_id": zone.id,
                    "zone_b_id": autre.id,
                    "numero_propose": round((n1 + n2) / 2, 2) if n1 is not None and n2 is not None else None,
                },
            )
        )


@dataclass
class Conflit:
    """Chevauchement signalé, d'après les géométries actuelles."""

    zone_a: Element
    zone_b: Element
    solutions: list[str]  # la première est celle par défaut ; vide : plus de chevauchement
    englobante: Element | None = None


def conflit(session: Session, signalement: Signalement) -> Conflit | None:
    """None si l'une des zones n'existe plus."""
    zones = [session.get(Element, signalement.proposition.get(c)) for c in ("zone_a_id", "zone_b_id")]
    if None in zones:
        return None
    a, b = (forme_shapely(_geo(z)) for z in zones)
    if not chevauchement(a, b):
        return Conflit(*zones, solutions=[])
    contour_a, contour_b = (Polygon(_geo(z).points).buffer(0) for z in zones)
    for grande, petite, contour in ((zones[0], b, contour_a), (zones[1], a, contour_b)):
        if imbriquee(petite, contour):
            return Conflit(*zones, solutions=["soustraire"], englobante=grande)
    return Conflit(*zones, solutions=["intermediaire", "abouter"] if aboutables(a, b) else ["intermediaire"])


def resoudre_chevauchement(session: Session, signalement: Signalement, solution: str | None = None) -> None:
    """Applique la solution choisie (à défaut, la première proposée)."""
    c = conflit(session, signalement)
    if c is None or not c.solutions:
        return
    solution = solution or c.solutions[0]
    if solution not in c.solutions:
        raise ValidationMetierError("Cette solution ne convient pas à ce chevauchement")
    connues = {z.id for z in zones_du_scenario(session, signalement.scenario_id)[0]}
    a, b = (forme_shapely(_geo(z)) for z in (c.zone_a, c.zone_b))
    if solution == "soustraire":
        _soustraire(session, c.englobante, c.zone_b if c.englobante is c.zone_a else c.zone_a)
    elif solution == "abouter":
        for zone, forme in zip((c.zone_a, c.zone_b), partager(a, b)):
            _redecouper(session, zone, forme)
    else:
        _creer_intermediaires(session, signalement, c, a.intersection(b))
        _redecouper(session, c.zone_a, a.difference(b))
        _redecouper(session, c.zone_b, b.difference(a))
    session.flush()
    # Une zone née de la découpe peut en recouvrir une troisième.
    for zone in zones_du_scenario(session, signalement.scenario_id)[0]:
        if zone.id not in connues:
            detecter_chevauchements(session, signalement.scenario_id, zone)
    verifier_toutes_appartenances(session, signalement.scenario_id)


def _soustraire(session: Session, grande: Element, petite: Element) -> None:
    """Le trou suit la petite zone : celui qu'elle recouvre en partie est repris, sauf là
    où se trouve une autre zone."""
    geo, masque = _geo(grande), forme_shapely(_geo(petite))
    permacoles, _ = zones_du_scenario(session, grande.scenario_id)
    autres = [forme_shapely(_geo(z)) for z in permacoles if z.id not in (grande.id, petite.id)]
    forme = Polygon(geo.points).buffer(0).difference(masque)
    for trou in (Polygon(t).buffer(0) for t in geo.trous or []):
        if chevauchement(trou, masque):
            trou = trou.intersection(unary_union(autres))
        forme = forme.difference(trou)
    _redecouper(session, grande, forme)


def _creer_intermediaires(session: Session, signalement: Signalement, c: Conflit, commun: BaseGeometry) -> None:
    """Une zone par partie de l'intersection, au numéro moyen des deux."""
    numero = signalement.proposition.get("numero_propose")
    # Même couverture du sol des deux côtés : la zone intermédiaire l'a aussi. Sinon, à dire.
    couvertures = {(zone.attributs or {}).get("couverture_sol") for zone in (c.zone_a, c.zone_b)}
    commune = couvertures.pop() if len(couvertures) == 1 else None
    for i, partie in enumerate(morceaux(commun)):
        session.add(
            Element(
                scenario_id=signalement.scenario_id,
                type_catalogue=c.zone_a.type_catalogue,
                categorie_erp=c.zone_a.categorie_erp,
                primitive_geometrique="polygone",
                geometrie=_en_geometrie(partie),
                attributs={"numero_zone": numero, **({"couverture_sol": commune} if commune else {})},
                nom=f"Zone {numero if numero is not None else 'intermédiaire'}" + (f" ({i + 1})" if i > 0 else ""),
            )
        )


def _redecouper(session: Session, zone: Element, forme: BaseGeometry) -> None:
    """La plus grande partie garde l'élément, les autres deviennent de nouvelles zones
    de même numéro."""
    parties = morceaux(forme)
    if not parties:
        session.delete(zone)
        return
    zone.geometrie = _en_geometrie(parties[0])
    for i, partie in enumerate(parties[1:]):
        session.add(
            Element(
                scenario_id=zone.scenario_id,
                type_catalogue=zone.type_catalogue,
                categorie_erp=zone.categorie_erp,
                primitive_geometrique="polygone",
                geometrie=_en_geometrie(partie),
                attributs=dict(zone.attributs or {}),
                nom=f"{zone.nom or 'Zone'} ({i + 2})",
            )
        )
