"""L'ERP réel : référentiel de guildes, habitats et livraisons. Actif si
PERMADESIGN_ERP_URL est défini ; mocks sinon.

Les deux applications n'ont pas encore de comptes communs : PermaDesign se connecte à
l'ERP avec un seul compte et lui nomme le designer qui exporte (`X-Designer`), dont
dépendent les habitats. Il se fie pour cela au droit de designer, accordé par un
administrateur (`User.est_designer`) : une adresse saisie à l'inscription ne prouve rien.
"""

import asyncio
import threading

import httpx

from ..ports.livraison_erp import LivraisonErpPort
from ..ports.referentiel_guildes import ReferentielGuildesPort
from ..ports.ressources_erp import ErpIndisponible, RessourcesErpPort
from ..services.erreurs import IntrouvableError, ValidationMetierError

# Une livraison porte tout le modèle : plus longue à recevoir qu'une lecture.
DELAIS = httpx.Timeout(60, connect=3)
PAGES_MAX = 50

CATEGORIES = {
    "ESTABLISHMENT": "etablissement",
    "ORNAMENTAL": "paysagere",
    "PERMA": "nourriciere",
    "vegetable": "nourriciere",
}


def _detail(reponse: httpx.Response) -> str:
    """Message de l'ERP, s'il en donne un ; sinon une phrase générale."""
    try:
        detail = reponse.json()["detail"]
    except (ValueError, KeyError, TypeError):
        return "L'ERP a refusé la demande"
    return " ".join(map(str, detail)) if isinstance(detail, list) else str(detail)


class ClientErp:
    def __init__(
        self,
        url: str,
        compte: str,
        mot_de_passe: str,
        transport: httpx.BaseTransport | None = None,
    ):
        self._url = url.rstrip("/")
        self._identifiants = {"username": compte, "password": mot_de_passe}
        self._transport = transport  # les tests le remplacent par un httpx.MockTransport
        self._jeton: str | None = None
        self._verrou = threading.Lock()

    def _connecter(self, client: httpx.Client, perime: str | None) -> str:
        with self._verrou:
            if self._jeton is None or self._jeton == perime:
                r = client.post("/api/v0/auth/token/", json=self._identifiants)
                if r.status_code in (400, 401):
                    raise ErpIndisponible("L'ERP refuse le compte configuré")
                r.raise_for_status()
                self._jeton = r.json()["access"]
            return self._jeton

    def appeler(self, methode: str, chemin: str, headers: dict | None = None, **options):
        """Réponse JSON. Lève ValidationMetierError si l'ERP refuse, ErpIndisponible
        s'il ne répond pas comme prévu."""
        try:
            with httpx.Client(base_url=self._url, transport=self._transport, timeout=DELAIS) as client:
                jeton = self._jeton or self._connecter(client, None)
                for essai in range(2):
                    r = client.request(methode, chemin, headers={**(headers or {}), "Authorization": f"Bearer {jeton}"}, **options)
                    if r.status_code != 401 or essai:
                        break
                    jeton = self._connecter(client, jeton)  # expiré : une seule reconnexion
                if r.status_code in (400, 403, 413):
                    raise ValidationMetierError(_detail(r))
                r.raise_for_status()
                return r.json()
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as e:
            raise ErpIndisponible("ERP injoignable, réessayez plus tard") from e


class LivraisonErpHttp(LivraisonErpPort):
    def __init__(self, client: ClientErp):
        self._client = client

    def habitats(self, designer: str) -> list[dict]:
        return self._client.appeler("GET", "/api/v0/design/habitats/", headers={"X-Designer": designer})

    def livrer(self, livrable: dict, designer: str) -> dict:
        return self._client.appeler(
            "POST", "/api/v0/design/deliveries/", json=livrable, headers={"X-Designer": designer}
        )


class ReferentielGuildesErp(ReferentielGuildesPort):
    """Guildes de l'ERP (et de PermaGuild). Leur identifiant est typé, « guild:42 » : il
    ne se confond pas avec ceux du référentiel fictif. L'ERP ne dit pas à quelles zones
    permacoles elles conviennent : elles sont toutes proposées."""

    def __init__(self, client: ClientErp):
        self._client = client

    async def rechercher(self, zone_permacole: float | None, publiques: bool = False) -> list[dict]:
        return await asyncio.to_thread(self._lire, publiques)

    def _lire(self, publiques: bool) -> list[dict]:
        guildes = []
        for page in range(1, PAGES_MAX + 1):
            params = {"page": page, **({"scope": "public"} if publiques else {})}
            lu = self._client.appeler("GET", "/api/v0/guilds/", params=params)
            guildes += lu["results"]
            if not lu["next"]:
                break
        return sorted((self._guilde(g) for g in guildes), key=lambda g: g["name"].casefold())

    @staticmethod
    def _guilde(g: dict) -> dict:
        return {
            "id": f"guild:{g['id']}",
            "name": g["name"],
            "shortname": g["shortname"],
            "description": g["description"] or "",
            "guild_type": g["guild_type"],
            "categorie": CATEGORIES.get(g["guild_type"], ""),
            "zones_compatibles": [],
            "plants": [],
        }


class RessourcesErpAbsentes(RessourcesErpPort):
    """L'ERP réel n'expose pas encore les ressources liées (spec 10.5) : ne rien
    montrer vaut mieux que les ressources fictives du mock sur de vrais objets."""

    def ressources(self, references: list[str]) -> dict[str, list[dict]]:
        return {}

    def detail(self, reference: str, ressource_id: str) -> dict:
        raise IntrouvableError(f"Ressource liée {ressource_id} introuvable")
