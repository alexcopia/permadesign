"""Climat et sol relus dans PermaGuild : les relevés faits autour des guildes
implantées, complétés par son estimation (NASA POWER, SoilGrids).

Pour chaque valeur, dans l'ordre : mesurée ou observée tout près, estimée par
PermaGuild, estimée ici (mocks). Actif si PERMADESIGN_PERMAGUILD_URL est défini.

Les deux applications n'ont pas encore de comptes communs : la lecture passe par un
compte de service, qui ne voit que les relevés partagés par leurs auteurs (sans nom
ni position exacte). Une panne ne bloque pas : l'estimation locale prend le relais,
et la vraie valeur est redemandée à la lecture suivante du terrain.
"""

import asyncio
import logging
import time

import httpx

from ..ports.climat import ClimatPort
from ..ports.pedologie import PedologiePort
from ..schemas.caracterisation import SOURCE_SECOURS
from ..schemas.climat import ClimatOut
from ..schemas.pedologie import PedologieOut
from .climat_mock import ClimatMock
from .pedologie_mock import PedologieMock

logger = logging.getLogger(__name__)

# L'estimation interroge des services publics : lente au premier appel, puis en cache.
DELAIS = httpx.Timeout(45, connect=3)
PAUSE_APRES_PANNE_S = 60
MEMOIRE_S = 600
RELEVES = ("measured", "observed")

TEXTURES = {
    "sandy": "sableuse",
    "sandy_loam": "limono-sableuse",
    "loam": "limoneuse",
    "clay_loam": "limono-argileuse",
    "clay": "argileuse",
    "calcareous_clay": "argilo-calcaire",
}
DRAINAGES = {"good": "bon", "medium": "moyen", "poor": "faible"}

# Champ d'ici → champ de PermaGuild. La zone climatique n'est pas reprise : le régime
# des pluies et les coefficients d'orage dépendent des noms de zones de PermaDesign.
CLIMAT = {
    "code_koppen": "koppen",
    "rusticite_usda": "hardiness_zone",
    "temperature_moyenne_c": "mean_temperature_c",
    "precipitations_mm": "precipitation_mm",
    "jours_de_gel": "frost_days",
}
PEDOLOGIE = {
    "unite_typologique": "soil_type",
    "texture": "texture",
    "ph": "ph",
    "profondeur_cm": "soil_depth_cm",
    "reserve_utile_mm": "water_reserve_mm",
    "drainage": "drainage",
    "matiere_organique_pct": "organic_matter_pct",
}


class PermaGuildIndisponible(Exception):
    pass


class LieuxPermaGuild:
    """Lecture des conditions d'un lieu : {champ: (valeur, source)}, partagée par les
    deux ports pour ne demander chaque lieu qu'une fois."""

    def __init__(
        self,
        url: str,
        compte: str,
        mot_de_passe: str,
        rayon_km: float = 5,
        transport: httpx.AsyncBaseTransport | None = None,
    ):
        self._url = url.rstrip("/")
        self._identifiants = {"username": compte, "password": mot_de_passe}
        self._rayon = rayon_km
        self._transport = transport  # les tests le remplacent par un httpx.MockTransport
        self._jeton: str | None = None
        self._verrou = asyncio.Lock()
        self._connus: dict[tuple[float, float], tuple[float, dict, set]] = {}
        self._pause_jusqu_a = 0.0

    async def lire(self, lat: float, lon: float) -> tuple[dict[str, tuple[object, str]], set[str]]:
        """Valeurs connues, et ce qui n'a pas répondu (« climate », « soil »)."""
        cle = (round(lat, 5), round(lon, 5))
        async with self._verrou:
            connu = self._connus.get(cle)
            if connu and time.monotonic() - connu[0] < MEMOIRE_S:
                return connu[1], connu[2]
            if time.monotonic() < self._pause_jusqu_a:
                raise PermaGuildIndisponible("en pause après une panne")
            try:
                valeurs, muets = await self._demander(*cle)
            except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError) as e:
                self._pause_jusqu_a = time.monotonic() + PAUSE_APRES_PANNE_S
                logger.warning("PermaGuild n'a pas donné les conditions du lieu : %s", type(e).__name__)
                raise PermaGuildIndisponible from e
            if not muets:
                self._connus[cle] = (time.monotonic(), valeurs, muets)
            return valeurs, muets

    async def _demander(self, lat: float, lon: float) -> tuple[dict, set]:
        ou = {"lat": lat, "lng": lon}
        async with httpx.AsyncClient(base_url=self._url, transport=self._transport, timeout=DELAIS) as client:
            proches = await self._get(client, "/api/v0/sites/nearby/", {**ou, "radius_km": self._rayon})
            estime = await self._get(client, "/api/v0/sites/estimate/", ou)
        valeurs = {
            champ: (estime["values"][champ], p["source"])
            for champ, p in estime["values"]["provenance"].items()
        }
        # Du plus loin au plus près : le relevé le plus proche a le dernier mot.
        for releve in reversed(proches):
            distance = f"{releve['distance_km']:g}".replace(".", ",")
            for champ, p in releve["values"]["provenance"].items():
                valeur = releve["values"].get(champ)
                if p["origin"] in RELEVES and valeur not in (None, ""):
                    valeurs[champ] = (valeur, f"relevé à {distance} km")
        return valeurs, set(estime["unavailable"])

    async def _get(self, client: httpx.AsyncClient, chemin: str, params: dict):
        for essai in range(2):
            if self._jeton is None:
                r = await client.post("/api/v0/auth/token/", json=self._identifiants)
                r.raise_for_status()
                self._jeton = r.json()["access"]
            r = await client.get(chemin, params=params, headers={"Authorization": f"Bearer {self._jeton}"})
            if r.status_code != 401 or essai:
                break
            self._jeton = None  # expiré : une nouvelle connexion, une seule fois
        r.raise_for_status()
        return r.json()


async def _completer(lieux: LieuxPermaGuild, service: str, base, champs: dict[str, str], lat: float, lon: float):
    """`base` (estimation locale), où chaque valeur connue de PermaGuild prend la place."""
    try:
        connues, muets = await lieux.lire(lat, lon)
    except PermaGuildIndisponible:
        return base.model_copy(update={"source": SOURCE_SECOURS})
    trouvees = {ici: connues[la] for ici, la in champs.items() if la in connues}
    if service in muets and not trouvees:
        return base.model_copy(update={"source": SOURCE_SECOURS})
    if not trouvees:
        return base
    valeurs = {ici: v for ici, (v, _) in trouvees.items()}
    if "texture" in valeurs:
        valeurs["texture"] = TEXTURES[valeurs["texture"]]
    if "drainage" in valeurs:
        valeurs["drainage"] = DRAINAGES[valeurs["drainage"]]
    sources = list(dict.fromkeys(s for _, s in trouvees.values()))
    reste = len(champs) - len(trouvees)
    source = f"PermaGuild ({', '.join(sources)})"
    if reste:
        source += f", {reste} valeur{'s' if reste > 1 else ''} d’après la région"
    return type(base)(**{**base.model_dump(), **valeurs, "source": source})


class ClimatPermaGuild(ClimatPort):
    fournisseur = "permaguild"

    def __init__(self, lieux: LieuxPermaGuild):
        self._lieux = lieux

    async def caracteriser(self, lat: float, lon: float, altitude_m: float | None) -> ClimatOut:
        base = await ClimatMock().caracteriser(lat, lon, altitude_m)
        return await _completer(self._lieux, "climate", base, CLIMAT, lat, lon)


class PedologiePermaGuild(PedologiePort):
    fournisseur = "permaguild"

    def __init__(self, lieux: LieuxPermaGuild):
        self._lieux = lieux

    async def caracteriser(self, lat: float, lon: float, altitude_m: float | None) -> PedologieOut:
        base = await PedologieMock().caracteriser(lat, lon, altitude_m)
        return await _completer(self._lieux, "soil", base, PEDOLOGIE, lat, lon)
