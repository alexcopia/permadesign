from pydantic import TypeAdapter
from sqlalchemy.orm import Session

from ..models import RendementSnapshot
from ..ports.climat import ClimatPort
from ..ports.pedologie import PedologiePort
from ..ports.rendement import RendementPort
from ..schemas.element import RendementEstimation, RendementManuel
from ..schemas.geometrie import Geometrie
from . import caracterisations
from .catalogue import obtenir_type
from .elements import obtenir_element
from .erreurs import ValidationMetierError
from .geometrie import aire

_adapter = TypeAdapter(Geometrie)


def _verifier_cultivable(session: Session, element) -> None:
    type_catalogue = obtenir_type(session, element.type_catalogue)
    if not type_catalogue.cultivable:
        raise ValidationMetierError(
            f"Le type '{element.type_catalogue}' n'est pas marqué cultivable"
        )


async def estimer(
    session: Session,
    port: RendementPort,
    element_id: int,
    data: RendementEstimation,
    climat_port: ClimatPort | None = None,
    pedologie_port: PedologiePort | None = None,
) -> RendementSnapshot:
    element = obtenir_element(session, element_id)
    _verifier_cultivable(session, element)

    parametres = data.model_dump(exclude_none=True)
    parametres.pop("projet_id_reference", None)
    # Surface déduite de la géométrie si non fournie explicitement.
    if "surface_m2" not in parametres:
        scenario = element.scenario
        taille = scenario.terrain.taille_cellule_m if scenario else 0.4
        aire_grille = aire(_adapter.validate_python(element.geometrie))
        if aire_grille:
            parametres["surface_m2"] = round(aire_grille * taille**2, 2)
    if "plante_ou_guilde" not in parametres and element.nom:
        parametres["plante_ou_guilde"] = element.nom
    # Climat et pédologie : données de référence du terrain, en cache (estimées
    # ou saisies), fournies explicitement plutôt que redéduites (spec 11.4).
    terrain = element.scenario.terrain if element.scenario else element.terrain
    if terrain is not None:
        for nature, p in (("climat", climat_port), ("pedologie", pedologie_port)):
            if p is not None:
                valeur = await caracterisations.obtenir(session, terrain, nature, p)
                parametres[nature] = valeur.model_dump(mode="json", exclude={"maj_le"})

    resultat = await port.estimer(parametres, data.projet_id_reference)
    snapshot = RendementSnapshot(
        element_id=element.id,
        valeur=resultat["valeur"],
        unite=resultat["unite"],
        methode="api",
        parametres_utilises=resultat["parametres_utilises"],
        projet_id_reference=data.projet_id_reference,
    )
    session.add(snapshot)
    session.flush()
    return snapshot


def enregistrer_manuel(session: Session, element_id: int, data: RendementManuel) -> RendementSnapshot:
    """Une estimation manuelle est explicitement marquée comme telle (spec 6.4)."""
    element = obtenir_element(session, element_id)
    _verifier_cultivable(session, element)
    snapshot = RendementSnapshot(
        element_id=element.id,
        valeur=data.valeur,
        unite=data.unite,
        methode="manuel",
        parametres_utilises={},
    )
    session.add(snapshot)
    session.flush()
    return snapshot


def historique(session: Session, element_id: int) -> list[RendementSnapshot]:
    element = obtenir_element(session, element_id)
    return sorted(element.rendement_snapshots, key=lambda s: s.timestamp, reverse=True)
