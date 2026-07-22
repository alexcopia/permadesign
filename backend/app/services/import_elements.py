"""Import en masse d'éléments depuis des coordonnées (GPS ou grille).

Le frontend a déjà normalisé le fichier (GeoJSON / CSV) en une liste
`ImportElementIn`. Ici : conversion GPS→grille, déduction de la primitive,
résolution du type (défaut element_libre), création en masse avec un SEUL
recalcul des zones à la fin, et remontée d'avertissements par élément (un
élément invalide n'échoue pas tout l'import).
"""

from sqlalchemy.orm import Session

from ..models import Terrain
from ..schemas.element import ElementCreate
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
    coords: list[tuple[float, float]], systeme: str, terrain: Terrain | None
) -> list[list[float]]:
    if systeme == "gps":
        if terrain is None:
            raise ValidationMetierError("Import GPS impossible : le terrain est inconnu")
        return [terrains_service.gps_point_vers_grille(lat, lon, terrain) for lat, lon in coords]
    return [[round(x, 2), round(y, 2)] for x, y in coords]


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


def importer(session: Session, scenario_id: int, request: ImportRequest) -> ImportResultat:
    scenario = obtenir_scenario(session, scenario_id)
    terrain = session.get(Terrain, scenario.terrain_id) if scenario.terrain_id else None

    crees = []
    avertissements: list[str] = []
    for i, item in enumerate(request.elements, start=1):
        try:
            points = _coords_vers_grille(item.coords, request.systeme, terrain)
            if not points:
                avertissements.append(f"Élément {i} ignoré : aucune coordonnée")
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
            if item.reference_externe:
                element.reference_externe = item.reference_externe
            if item.reference_produit:
                element.reference_produit = item.reference_produit
            crees.append(element)
        except (ValidationMetierError, ValueError) as erreur:
            avertissements.append(f"Élément {i} ignoré : {erreur}")

    session.flush()
    # Un seul recalcul des appartenances de zones pour tout l'import.
    if crees:
        zones_service.verifier_toutes_appartenances(session, scenario_id)
        session.flush()

    # Perspective regroupant les éléments importés (nom tronqué + dédoublonné).
    nom_perspective = None
    base = (request.perspective_nom or "").strip()[:NOM_PERSPECTIVE_MAX]
    if base and crees:
        nom_perspective = _nom_perspective_unique(session, scenario_id, base)
        perspective = perspectives_service.creer(
            session, scenario_id, PerspectiveCreate(nom=nom_perspective)
        )
        perspective.element_ids = [e.id for e in crees]
        session.flush()

    return ImportResultat(
        crees=[elements_service.serialiser(e) for e in crees],
        avertissements=avertissements,
        perspective=nom_perspective,
    )
