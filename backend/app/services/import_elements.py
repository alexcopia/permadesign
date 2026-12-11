"""Import en masse d'éléments depuis des coordonnées (GPS ou grille).

Le frontend a déjà normalisé le fichier (GeoJSON / CSV) en une liste
`ImportElementIn` ; les adaptateurs (PermaGuild…) produisent le même format.
Ici : conversion GPS→grille, déduction de la primitive, résolution du type
(défaut element_libre), un SEUL recalcul des zones à la fin, et remontée
d'avertissements par élément (un élément invalide n'échoue pas tout l'import).

Idempotence : un objet est lié à un élément du scénario
- par sa référence ERP (`reference_externe`, ex. « guild_implantation:42 ») pour
  les objets de l'écosystème (ERP, PermaGuild) — identité unique ;
- sinon par (`source`, `id_source`) pour les sources hors écosystème (fichier
  de relevé…), via Element.source_externe / id_source_externe.
Un réimport met à jour l'élément lié au lieu d'en créer un doublon :
- mode « esquisse » : géométrie de conception, nom, attributs ;
- mode « releve_terrain » : nouvelle capture « vérifié terrain » si la position
  a changé (l'esquisse n'est jamais écrasée, spec 6.2).
Les coordonnées GPS brutes sont conservées (traçabilité, recalage).
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Element, GeometrieSnapshot, Terrain
from ..schemas.element import CaptureTerrainCreate, ElementCreate
from ..schemas.imports import ImportElementIn, ImportRequest, ImportResultat
from ..schemas.perspective import PerspectiveCreate
from . import catalogue as catalogue_service
from . import elements as elements_service
from . import perspectives as perspectives_service
from . import terrains as terrains_service
from . import zones as zones_service
from .erreurs import IntrouvableError, ValidationMetierError
from .scenarios import obtenir_scenario

TYPE_DEFAUT = "element_libre"
NOM_PERSPECTIVE_MAX = 40


def _nom_perspective_unique(session: Session, scenario_id: int, base: str) -> str:
    existants = {p.nom for p in perspectives_service.lister(session, scenario_id)}
    if base not in existants:
        return base
    i = 2
    while f"{base} ({i})" in existants:
        i += 1
    return f"{base} ({i})"


def _coords_vers_grille(
    coords: list[tuple[float, ...]], systeme: str, terrain: Terrain | None
) -> list[list[float]]:
    if systeme == "gps":
        if terrain is None:
            raise ValidationMetierError("Import GPS impossible : le terrain est inconnu")
        # L'altitude éventuelle (3e valeur) n'entre pas dans la géométrie de grille.
        return [terrains_service.gps_point_vers_grille(c[0], c[1], terrain) for c in coords]
    return [[round(c[0], 2), round(c[1], 2)] for c in coords]


def _deduire_primitive(nb_points: int) -> str:
    if nb_points <= 1:
        return "point"
    if nb_points == 2:
        return "ligne"
    return "polygone"


def _construire_geometrie(primitive: str, points: list[list[float]]) -> dict:
    if primitive == "point":
        return {"type": "point", "x": points[0][0], "y": points[0][1]}
    if primitive == "ligne":
        return {"type": "ligne", "points": points, "mode": "angulaire"}
    if primitive == "polygone":
        # Retire le point de fermeture dupliqué (convention GeoJSON).
        pts = points[:-1] if len(points) > 3 and points[0] == points[-1] else points
        return {"type": "polygone", "points": pts}
    raise ValidationMetierError(f"Primitive '{primitive}' non supportée à l'import")


def _resoudre_type(
    session: Session, item: ImportElementIn, primitive: str
) -> tuple[str, dict, str | None]:
    """Retourne (type_slug, attributs, avertissement)."""
    if not item.type:
        return TYPE_DEFAUT, {}, None
    try:
        type_catalogue = catalogue_service.obtenir_type(session, item.type)
    except IntrouvableError:
        return TYPE_DEFAUT, {}, f"type inconnu « {item.type} » → élément libre"
    if primitive not in type_catalogue.primitives:
        return (
            TYPE_DEFAUT,
            {},
            f"type « {item.type} » incompatible avec la primitive {primitive} → élément libre",
        )
    return item.type, item.attributs, None


def _elements_lies(session: Session, scenario_id: int, source: str) -> dict[str, Element]:
    """Éléments du scénario liés à la source, par identifiant source."""
    lies = session.scalars(
        select(Element).where(
            Element.scenario_id == scenario_id,
            Element.source_externe == source,
            Element.id_source_externe.is_not(None),
        )
    )
    return {e.id_source_externe: e for e in lies}


def _elements_par_reference(session: Session, scenario_id: int) -> dict[str, Element]:
    """Éléments du scénario liés à un objet de l'écosystème ERP."""
    lies = session.scalars(
        select(Element).where(
            Element.scenario_id == scenario_id, Element.reference_externe.is_not(None)
        )
    )
    return {e.reference_externe: e for e in lies}


def _derniere_capture(element: Element) -> GeometrieSnapshot | None:
    captures = [s for s in element.geometrie_snapshots if s.stade == "verifie_terrain"]
    return max(captures, key=lambda s: (s.timestamp, s.id)) if captures else None


def _ajouter_releve(
    session: Session, element: Element, geometrie: dict, source: str, coords_gps: list | None
) -> bool:
    """Capture « vérifié terrain » si la position diffère du dernier relevé."""
    derniere = _derniere_capture(element)
    if derniere is not None and derniere.geometrie == geometrie:
        return False
    snapshot = elements_service.ajouter_capture_terrain(
        session, element.id, CaptureTerrainCreate(geometrie=geometrie, source=source)
    )
    snapshot.coords_gps = coords_gps
    # Relation rechargée : dernière capture à jour (sérialisation, réimport).
    session.expire(element, ["geometrie_snapshots"])
    return True


def _mettre_a_jour_esquisse(
    session: Session, element: Element, item: ImportElementIn, geometrie: dict, attributs: dict
) -> bool:
    """Applique géométrie, nom et attributs importés ; True si quelque chose change.
    Le type n'est jamais modifié (pas de reclassement implicite)."""
    change = False
    if element.geometrie != geometrie:
        element.geometrie = geometrie
        change = True
    if item.nom and element.nom != item.nom:
        element.nom = item.nom
        change = True
    if attributs:
        fusion = {**(element.attributs or {}), **attributs}
        if fusion != (element.attributs or {}):
            element.attributs = fusion
            change = True
    if item.reference_produit and element.reference_produit != item.reference_produit:
        element.reference_produit = item.reference_produit
        change = True
    return change


def importer(session: Session, scenario_id: int, request: ImportRequest) -> ImportResultat:
    scenario = obtenir_scenario(session, scenario_id)
    terrain = session.get(Terrain, scenario.terrain_id) if scenario.terrain_id else None
    source = (request.source or "").strip() or None
    lies = _elements_lies(session, scenario_id, source) if source else {}
    par_reference = _elements_par_reference(session, scenario_id)

    crees: list[Element] = []
    mis_a_jour: list[Element] = []
    inchanges = 0
    releves = 0
    avertissements: list[str] = []
    for i, item in enumerate(request.elements, start=1):
        try:
            points = _coords_vers_grille(item.coords, request.systeme, terrain)
            if not points:
                avertissements.append(f"Élément {i} ignoré : aucune coordonnée")
                continue
            coords_gps = [list(c) for c in item.coords] if request.systeme == "gps" else None
            id_source = (item.id_source or "").strip() or None
            reference = (item.reference_externe or "").strip() or None
            libelle = reference or id_source
            if reference:
                existant = par_reference.get(reference)
            else:
                existant = lies.get(id_source) if source and id_source else None

            if existant is not None:
                primitive = item.primitive or _deduire_primitive(len(points))
                if primitive != existant.primitive_geometrique:
                    avertissements.append(
                        f"Élément {i} ({libelle}) ignoré : primitive {primitive} ≠ "
                        f"{existant.primitive_geometrique} de l'élément lié"
                    )
                    continue
                geometrie = _construire_geometrie(primitive, points)
                if request.mode == "releve_terrain":
                    change = _ajouter_releve(session, existant, geometrie, source, coords_gps)
                    releves += change
                else:
                    attributs = (
                        catalogue_service.valider_attributs(
                            catalogue_service.obtenir_type(session, existant.type_catalogue),
                            item.attributs,
                        )
                        if item.attributs
                        else {}
                    )
                    change = _mettre_a_jour_esquisse(session, existant, item, geometrie, attributs)
                if coords_gps is not None:
                    existant.coords_gps_source = coords_gps
                if change:
                    if existant not in mis_a_jour:
                        mis_a_jour.append(existant)
                else:
                    inchanges += 1
                continue

            primitive = item.primitive or _deduire_primitive(len(points))
            type_slug, attributs, avert = _resoudre_type(session, item, primitive)
            if avert:
                avertissements.append(f"Élément {i} : {avert}")
            geometrie = _construire_geometrie(primitive, points)
            data = ElementCreate(
                type_catalogue=type_slug,
                primitive_geometrique=primitive,
                geometrie=geometrie,
                nom=item.nom,
                attributs=attributs,
            )
            element, _ = elements_service.construire_element(session, scenario_id, data)
            if item.reference_produit:
                element.reference_produit = item.reference_produit
            element.coords_gps_source = coords_gps
            if reference:
                element.reference_externe = reference
                par_reference[reference] = element
            elif source and id_source:
                element.source_externe = source
                element.id_source_externe = id_source
                lies[id_source] = element
            if request.mode == "releve_terrain":
                # Objet réel absent du design : l'esquisse part de la position
                # relevée, conservée aussi comme premier relevé terrain.
                session.flush()
                releves += _ajouter_releve(session, element, geometrie, source or "import", coords_gps)
            crees.append(element)
        except (ValidationMetierError, ValueError) as erreur:
            avertissements.append(f"Élément {i} ignoré : {erreur}")

    session.flush()
    # Un seul recalcul des appartenances de zones pour tout l'import.
    if crees or mis_a_jour:
        zones_service.verifier_toutes_appartenances(session, scenario_id)
        session.flush()

    # Perspective regroupant les éléments importés. Avec une source, la
    # perspective du même nom est complétée (réimport) ; sinon nom dédoublonné.
    nom_perspective = None
    base = (request.perspective_nom or "").strip()[:NOM_PERSPECTIVE_MAX]
    concernes = crees + mis_a_jour
    if base and concernes:
        existante = next(
            (p for p in perspectives_service.lister(session, scenario_id) if p.nom == base), None
        )
        if source and existante is not None:
            perspective = existante
        else:
            perspective = perspectives_service.creer(
                session,
                scenario_id,
                PerspectiveCreate(nom=_nom_perspective_unique(session, scenario_id, base)),
            )
        ids = list(perspective.element_ids or [])
        perspective.element_ids = ids + [e.id for e in concernes if e.id not in ids]
        nom_perspective = perspective.nom
        session.flush()

    return ImportResultat(
        crees=[elements_service.serialiser(e) for e in crees],
        mis_a_jour=[elements_service.serialiser(e) for e in mis_a_jour],
        inchanges=inchanges,
        releves=releves,
        avertissements=avertissements,
        perspective=nom_perspective,
    )
