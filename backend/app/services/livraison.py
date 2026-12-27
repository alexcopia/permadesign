"""Livraison de versions à l'ERP (spec 10.3) : livrer = publier une version,
qui devient un livrable immuable côté ERP. Pas de calcul de différences :
l'ERP compare les livrables si son processus l'exige. L'étape est fournie par
l'ERP (maître du processus) et n'est jamais interprétée ici."""

import re

from pydantic import TypeAdapter
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Element, LivraisonVersion, Terrain, VersionScenario
from ..ports.livraison_erp import LivraisonErpPort
from ..schemas.geometrie import Geometrie
from . import versions as versions_service
from .erreurs import ValidationMetierError
from .geometrie import forme_shapely, point_reference
from .scenarios import obtenir_scenario
from .terrains import grille_vers_gps

GUILDE = "guilde"
# Guilde de l'ERP, à distinguer de celles du référentiel fictif (numéros seuls).
GUILDE_ERP = re.compile(r"guild:\d{1,18}")
_GEOMETRIE = TypeAdapter(Geometrie)


def etapes(session: Session, scenario_id: int, port: LivraisonErpPort) -> list[dict]:
    terrain = obtenir_scenario(session, scenario_id).terrain
    return port.etapes({"id": terrain.id, "code": terrain.code, "nom": terrain.nom})


def _implantations(terrain: Terrain, elements: list[dict]) -> list[dict]:
    """Guildes dessinées. On choisit une guilde, mais on dessine toujours une
    implantation de guilde : si elle n'existe pas dans PermaGuild, l'ERP l'y crée."""
    trouvees = []
    for e in elements:
        guilde = (e.get("attributs") or {}).get("guilde_modele")
        if e["type_catalogue"] != GUILDE or not GUILDE_ERP.fullmatch(str(guilde or "")):
            continue
        geometrie = _GEOMETRIE.validate_python(e["geometrie"])
        lat, lon = grille_vers_gps(*point_reference(geometrie), terrain)
        surface = None
        if geometrie.type in ("cercle", "ellipse", "polygone"):
            forme = forme_shapely(geometrie)
            if forme.geom_type == "Polygon" and not forme.is_empty:  # contour croisé : le point suffit
                sommets = (grille_vers_gps(x, y, terrain) for x, y in forme.exterior.coords)
                surface = {
                    "type": "Polygon",
                    "coordinates": [[[round(o, 8), round(a, 8)] for a, o in sommets]],
                }
        trouvees.append({
            "element_id": e["id"],
            "guilde": guilde,
            "reference": e.get("reference_externe"),
            "lat": round(lat, 8),
            "lng": round(lon, 8),
            "surface": surface,
        })
    return trouvees


def livrable(session: Session, version: VersionScenario, etape_id: str) -> dict:
    scenario = version.scenario
    terrain = scenario.terrain
    # La référence d'un élément peut être plus récente que la version : l'ERP doit le
    # reconnaître quand on livre une version d'avant sa première livraison.
    actuelles = dict(
        session.execute(
            select(Element.id, Element.reference_externe).where(
                Element.scenario_id == scenario.id, Element.reference_externe.is_not(None)
            )
        ).all()
    )
    elements = [
        {**e, "reference_externe": actuelles.get(e["id"]) or e.get("reference_externe")}
        for e in version.contenu["elements"]
    ]
    return {
        "etape_id": etape_id,
        "terrain": {"id": terrain.id, "code": terrain.code, "nom": terrain.nom},
        "scenario": {"id": scenario.id, "nom": scenario.nom},
        "version": {
            "id": version.id,
            "version": version.version,
            "nom": version.nom,
            "description": version.description,
            "cree_le": version.cree_le.isoformat(),
            "auteur": version.auteur.nom if version.auteur else None,
        },
        # Modèle complet de la version (éléments avec leur identité, flux, zones ;
        # éléments préexistants du terrain en contexte).
        "modele": {**version.contenu, "elements": elements},
        "implantations": _implantations(terrain, elements),
    }


def preparer(
    session: Session,
    scenario_id: int,
    port: LivraisonErpPort,
    etape_id: str,
    version_id: int | None = None,
    auteur_id: int | None = None,
) -> tuple[VersionScenario, bool]:
    """Version à livrer, et si elle a été prise d'office. Un refus de l'ERP la laisse
    en place : l'essai suivant la reprend."""
    scenario = obtenir_scenario(session, scenario_id)
    if etape_id not in {e["id"] for e in etapes(session, scenario_id, port)}:
        raise ValidationMetierError(f"Étape « {etape_id} » inconnue de l'ERP pour ce projet")
    if version_id is not None:
        return versions_service.obtenir_version(session, scenario_id, version_id), False
    version = versions_service.version_courante(session, scenario)
    if version is not None:
        return version, False
    return versions_service.creer_version(
        session, scenario, nom="Livraison", origine="livraison", auteur_id=auteur_id
    ), True


def enregistrer(session: Session, version: VersionScenario, resultat: dict, auteur_id: int | None = None) -> dict:
    # Références attribuées par l'ERP : premier passage d'un élément, ou objet recréé
    # parce qu'il n'existait plus (hors conception, la version n'en est pas modifiée).
    references = {}
    for element_id, reference in resultat["references"].items():
        element = session.get(Element, int(element_id))
        if element is not None and element.scenario_id == version.scenario_id:
            element.reference_externe = reference
            references[str(element_id)] = reference
    livraison = LivraisonVersion(
        version_id=version.id,
        livrable_id=resultat["livrable_id"],
        etape_id=resultat["etape_id"],
        etape_libelle=resultat["etape_libelle"],
        indice=resultat.get("indice"),
        auteur_id=auteur_id,
    )
    session.add(livraison)
    session.flush()
    session.refresh(version, ["livraisons"])
    return {
        "livraison": livraison,
        "version": version,
        "references_attribuees": references,
        "guildes_sans_modele": _sans_implantation(session, version),
    }


def _sans_implantation(session: Session, version: VersionScenario) -> int:
    """Guildes de cette version, encore dessinées, que l'ERP n'a pas pu implanter."""
    guildes = [e["id"] for e in version.contenu["elements"] if e["type_catalogue"] == GUILDE]
    sans = select(Element.id).where(Element.id.in_(guildes), Element.reference_externe.is_(None))
    return len(session.scalars(sans).all())
