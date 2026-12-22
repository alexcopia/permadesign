"""Climat, pluies mensuelles et pédologie du terrain, mis en cache en base (spec 11.4).

Données de référence du terrain entier : estimées une fois par le fournisseur
(port), puis relues, plutôt que redéduites à chaque appel (rendement…).
L'estimation est refaite si ses entrées changent (ancrage, altitude moyenne du
relief). Une saisie manuelle prime : elle n'est jamais écrasée, sauf demande
explicite de réestimation.

Les pluies mensuelles estimées découlent du climat : elles ne sont pas enregistrées.
Saisies, elles donnent à leur tour la pluie annuelle du climat.
"""

from datetime import datetime, timezone

from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..models import CaracterisationTerrain, Terrain
from ..ports.climat import ClimatPort
from ..ports.pedologie import PedologiePort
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


def _empreinte(terrain: Terrain) -> str:
    alt = _altitude(terrain)
    return f"{terrain.ancrage_lat:.5f},{terrain.ancrage_lon:.5f},{'-' if alt is None else round(alt)}"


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
    empreinte = _empreinte(terrain)
    if cache is not None and (cache.origine == "manuel" or cache.empreinte == empreinte):
        return _sortie(terrain, cache)
    estimation = await port.caracteriser(terrain.ancrage_lat, terrain.ancrage_lon, _altitude(terrain))
    valeurs = estimation.model_dump(mode="json", exclude=CHAMPS_META)
    if cache is None:
        cache = CaracterisationTerrain(terrain_id=terrain.id, nature=nature)
        terrain.caracterisations.append(cache)
    cache.valeurs = valeurs
    cache.origine = "estimation"
    cache.source = estimation.source
    cache.empreinte = empreinte
    cache.maj_le = datetime.now(timezone.utc)
    session.flush()
    return _sortie(terrain, cache)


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
    """Abandonne la valeur en cache (saisie comprise) et redemande l'estimation."""
    cache = _cache(terrain, nature)
    if cache is not None:
        terrain.caracterisations.remove(cache)
        session.flush()
    return await obtenir(session, terrain, nature, port)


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
        session.flush()
    return await obtenir_precipitations(session, terrain, port)
