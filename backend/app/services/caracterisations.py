"""Climat, pluies mensuelles et pédologie du terrain, mis en cache en base (spec 11.4).

Données de référence du terrain entier : estimées une fois par le fournisseur
(port), puis relues, plutôt que redéduites à chaque appel (rendement…).
L'estimation est refaite si ses entrées changent (ancrage, altitude moyenne du
relief). Une saisie manuelle prime : elle n'est jamais écrasée, sauf demande
explicite de réestimation.

Les pluies mensuelles estimées découlent du climat : elles ne sont pas enregistrées.
Saisies, elles donnent à leur tour la pluie annuelle du climat.

Une fiche de terrain demande tout à la fois : les écritures se font hors de la boucle
asyncio (`run_in_threadpool`). Sur la boucle, attendre le verrou de SQLite empêcherait
la requête qui le tient de valider, et bloquerait tout le serveur jusqu'au délai.
"""

from datetime import datetime, timezone

from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import Session

from ..models import CaracterisationTerrain, Terrain
from ..ports.climat import ClimatPort
from ..ports.pedologie import PedologiePort
from ..schemas.caracterisation import SOURCE_SECOURS
from ..schemas.climat import ClimatOut
from ..schemas.pedologie import PedologieOut
from ..schemas.precipitations import PrecipitationsOut, PrecipitationsSaisie
from . import precipitations as pluies

SORTIES: dict[str, type[BaseModel]] = {
    "climat": ClimatOut,
    "pedologie": PedologieOut,
    "precipitations": PrecipitationsOut,
}
CHAMPS_META = {"source", "origine", "maj_le"}


def _altitude(terrain: Terrain) -> float | None:
    return None if terrain.mnt is None else (terrain.mnt.alt_min + terrain.mnt.alt_max) / 2


def _empreinte(terrain: Terrain, port: ClimatPort | PedologiePort) -> str:
    alt = _altitude(terrain)
    entrees = f"{terrain.ancrage_lat:.5f},{terrain.ancrage_lon:.5f},{'-' if alt is None else round(alt)}"
    return f"{entrees},{port.fournisseur}" if port.fournisseur else entrees


def _cache(terrain: Terrain, nature: str) -> CaracterisationTerrain | None:
    return next((c for c in terrain.caracterisations if c.nature == nature), None)


def _sortie(terrain: Terrain, c: CaracterisationTerrain):
    sortie = SORTIES[c.nature](**c.valeurs, source=c.source, origine=c.origine, maj_le=c.maj_le)
    if isinstance(sortie, ClimatOut):
        mensuelles = _cache(terrain, "precipitations")
        if mensuelles is not None:
            sortie.precipitations_mm = round(sum(mensuelles.valeurs["moyennes"]), 1)
    return sortie


async def obtenir(
    session: Session, terrain: Terrain, nature: str, port: ClimatPort | PedologiePort
):
    """Valeur en cache si elle est à jour (ou saisie à la main), sinon estimée et
    enregistrée."""
    cache = _cache(terrain, nature)
    if cache is not None and (cache.origine == "manuel" or cache.empreinte == _empreinte(terrain, port)):
        return _sortie(terrain, cache)
    return await _estimer(session, terrain, nature, port)


async def _estimer(
    session: Session,
    terrain: Terrain,
    nature: str,
    port: ClimatPort | PedologiePort,
    ecraser_saisie: bool = False,
):
    empreinte = _empreinte(terrain, port)
    estimation = await port.caracteriser(terrain.ancrage_lat, terrain.ancrage_lon, _altitude(terrain))
    if estimation.source == SOURCE_SECOURS:
        empreinte = None
    cache = await run_in_threadpool(
        _enregistrer, session, terrain, nature, estimation, empreinte, ecraser_saisie
    )
    return _sortie(terrain, cache)


def _enregistrer(
    session: Session,
    terrain: Terrain,
    nature: str,
    estimation: BaseModel,
    empreinte: str | None,
    ecraser_saisie: bool,
) -> CaracterisationTerrain:
    """Enregistre l'estimation et rend la valeur en vigueur. Une autre requête a pu
    écrire entre-temps : sa ligne est remplacée, sauf si c'est une saisie."""
    session.flush()
    valeurs = {
        "valeurs": estimation.model_dump(mode="json", exclude=CHAMPS_META),
        "origine": "estimation",
        "source": estimation.source,
        "empreinte": empreinte,
        "maj_le": datetime.now(timezone.utc),
    }
    session.execute(
        insert(CaracterisationTerrain)
        .values(terrain_id=terrain.id, nature=nature, **valeurs)
        .on_conflict_do_update(
            index_elements=["terrain_id", "nature"],
            set_=valeurs,
            where=None if ecraser_saisie else CaracterisationTerrain.origine != "manuel",
        )
    )
    # Relu en base : la ligne en vigueur n'est pas forcément celle proposée ici.
    for c in terrain.caracterisations:
        session.expire(c)
    session.expire(terrain, ["caracterisations"])
    return _cache(terrain, nature)


def saisir(session: Session, terrain: Terrain, nature: str, valeurs: BaseModel):
    """Saisie manuelle (ex. analyse de sol, station météo locale) : prime sur
    l'estimation et n'est plus réestimée d'office."""
    cache = _cache(terrain, nature)
    if cache is None:
        cache = CaracterisationTerrain(terrain_id=terrain.id, nature=nature)
        terrain.caracterisations.append(cache)
    precedentes = dict(cache.valeurs or {})
    # Champs hors saisie (ex. altitude retenue du climat) conservés.
    cache.valeurs = {**precedentes, **valeurs.model_dump(mode="json")}
    cache.origine = "manuel"
    cache.source = "saisie manuelle"
    cache.empreinte = None
    cache.maj_le = datetime.now(timezone.utc)
    session.flush()
    return _sortie(terrain, cache)


async def reestimer(
    session: Session, terrain: Terrain, nature: str, port: ClimatPort | PedologiePort
):
    """Redemande l'estimation, qui remplace la valeur en cache (saisie comprise)."""
    return await _estimer(session, terrain, nature, port, ecraser_saisie=True)


async def obtenir_precipitations(session: Session, terrain: Terrain, port: ClimatPort) -> PrecipitationsOut:
    """Pluies mensuelles saisies, sinon estimées d'après le climat du terrain."""
    cache = _cache(terrain, "precipitations")
    if cache is not None:
        return _sortie(terrain, cache)
    climat = await obtenir(session, terrain, "climat", port)
    return pluies.estimer(climat.zone, climat.precipitations_mm)


def saisir_precipitations(session: Session, terrain: Terrain, valeurs: PrecipitationsSaisie) -> PrecipitationsOut:
    return saisir(session, terrain, "precipitations", valeurs)


async def reestimer_precipitations(session: Session, terrain: Terrain, port: ClimatPort) -> PrecipitationsOut:
    cache = _cache(terrain, "precipitations")
    if cache is not None:
        terrain.caracterisations.remove(cache)
    estimees = await obtenir_precipitations(session, terrain, port)
    await run_in_threadpool(session.flush)
    return estimees
