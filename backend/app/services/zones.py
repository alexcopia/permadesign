"""Appartenance aux zones et chevauchements de zones permacoles (spec 5.3, 6.1).

Les zones sont des éléments dont le type de catalogue porte `est_zone`
('permacole' ou 'fonctionnelle'), toujours en primitive polygone.
Aucun recalcul silencieux : les divergences produisent des signalements.
"""

from pydantic import TypeAdapter
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Element, Signalement, TypeCatalogue
from ..schemas.geometrie import Geometrie
from .baissieres import ZONE_BAISSIERES
from .geometrie import forme_shapely, point_reference

_adapter = TypeAdapter(Geometrie)

SEUIL_CHEVAUCHEMENT = 1e-6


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
    from shapely.geometry import Point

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


def detecter_chevauchements(session: Session, scenario_id: int, zone: Element) -> None:
    """Chevauchement entre zones permacoles numérotées : avertissement non bloquant
    avec proposition de zone intermédiaire (spec 5.3)."""
    permacoles, _ = zones_du_scenario(session, scenario_id)
    forme = forme_shapely(_geo(zone))
    for autre in permacoles:
        if autre.id == zone.id:
            continue
        intersection = forme.intersection(forme_shapely(_geo(autre)))
        if intersection.area <= SEUIL_CHEVAUCHEMENT:
            continue
        if _signalement_existant(session, zone.id, "chevauchement_zones"):
            continue
        n1, n2 = numero_zone(zone), numero_zone(autre)
        numero_propose = round((n1 + n2) / 2, 2) if n1 is not None and n2 is not None else None
        session.add(
            Signalement(
                scenario_id=scenario_id,
                element_id=zone.id,
                type="chevauchement_zones",
                message=(
                    f"Les zones « {zone.nom or zone.id} » et « {autre.nom or autre.id} » se "
                    "chevauchent. Une zone intermédiaire peut résoudre l'intersection."
                ),
                proposition={
                    "zone_a_id": zone.id,
                    "zone_b_id": autre.id,
                    "numero_propose": numero_propose,
                },
            )
        )


def resoudre_chevauchement(session: Session, signalement: Signalement) -> None:
    """Crée la zone intermédiaire et découpe géométriquement les zones d'origine
    par intersection et différence (spec 5.3)."""
    from shapely.geometry import MultiPolygon, Polygon

    proposition = signalement.proposition
    zone_a = session.get(Element, proposition["zone_a_id"])
    zone_b = session.get(Element, proposition["zone_b_id"])
    if zone_a is None or zone_b is None:
        return
    forme_a = forme_shapely(_geo(zone_a))
    forme_b = forme_shapely(_geo(zone_b))
    intersection = forme_a.intersection(forme_b)
    if intersection.area <= SEUIL_CHEVAUCHEMENT:
        return

    def parties(geom) -> list[Polygon]:
        if isinstance(geom, Polygon):
            return [geom]
        if isinstance(geom, MultiPolygon):
            return [g for g in geom.geoms if g.area > SEUIL_CHEVAUCHEMENT]
        return []

    def en_geometrie(polygone: Polygon) -> dict:
        points = [[round(x, 3), round(y, 3)] for x, y in polygone.exterior.coords[:-1]]
        return {"type": "polygone", "points": points, "rayon_angles": 0}

    # Même couverture du sol des deux côtés : la zone intermédiaire l'a aussi. Sinon, à dire.
    couvertures = {(zone.attributs or {}).get("couverture_sol") for zone in (zone_a, zone_b)}
    commune = couvertures.pop() if len(couvertures) == 1 else None

    # Une zone intermédiaire par partie de l'intersection.
    for i, partie in enumerate(parties(intersection)):
        session.add(
            Element(
                scenario_id=signalement.scenario_id,
                type_catalogue=zone_a.type_catalogue,
                categorie_erp=zone_a.categorie_erp,
                primitive_geometrique="polygone",
                geometrie=en_geometrie(partie),
                attributs={
                    "numero_zone": proposition.get("numero_propose"),
                    **({"couverture_sol": commune} if commune else {}),
                },
                nom=f"Zone {proposition.get('numero_propose')}"
                + (f" ({i + 1})" if i > 0 else ""),
            )
        )

    # Découpe des zones d'origine (la plus grande partie garde l'élément, les
    # autres parties deviennent de nouvelles zones de même numéro).
    for zone, forme in ((zone_a, forme_a.difference(forme_b)), (zone_b, forme_b.difference(forme_a))):
        morceaux = sorted(parties(forme), key=lambda g: g.area, reverse=True)
        if not morceaux:
            session.delete(zone)
            continue
        zone.geometrie = en_geometrie(morceaux[0])
        for i, morceau in enumerate(morceaux[1:]):
            session.add(
                Element(
                    scenario_id=signalement.scenario_id,
                    type_catalogue=zone.type_catalogue,
                    categorie_erp=zone.categorie_erp,
                    primitive_geometrique="polygone",
                    geometrie=en_geometrie(morceau),
                    attributs=dict(zone.attributs or {}),
                    nom=f"{zone.nom or 'Zone'} ({i + 2})",
                )
            )
    session.flush()
    verifier_toutes_appartenances(session, signalement.scenario_id)
