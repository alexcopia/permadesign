"""Conditions du lieu relues dans PermaGuild (transport simulé, aucun appel réseau)."""

import asyncio

import httpx
import pytest

from app.adapters.climat_mock import ClimatMock
from app.adapters.lieu_permaguild import ClimatPermaGuild, LieuxPermaGuild, PedologiePermaGuild
from app.models import Terrain
from app.schemas.caracterisation import SOURCE_SECOURS
from app.services import caracterisations

ICI = (47.47, -0.55, 40.0)


def _valeurs(origine, source="", **valeurs):
    return {**valeurs, "provenance": {c: {"origin": origine, "source": source} for c in valeurs}}


ESTIME = {
    "values": {
        "mean_temperature_c": 12.0, "precipitation_mm": 714, "koppen": "Cfb", "hardiness_zone": "9a",
        "frost_days": 32, "climate_zone": "Océanique tempéré", "texture": "loam", "ph": 6.4,
        "provenance": {
            **{c: {"origin": "estimated", "source": "NASA POWER"} for c in
               ("mean_temperature_c", "precipitation_mm", "koppen", "hardiness_zone", "frost_days", "climate_zone")},
            **{c: {"origin": "estimated", "source": "SoilGrids"} for c in ("texture", "ph")},
        },
    },
    "unavailable": [],
}


class Serveur:
    """PermaGuild simulé : jeton exigé, réponses modifiables, appels comptés."""

    def __init__(self, proches=(), estime=ESTIME):
        self.proches, self.estime = list(proches), estime
        self.panne, self.jeton, self.appels = False, "j1", []

    def __call__(self, requete):
        self.appels.append(requete.url.path)
        if self.panne:
            raise httpx.ConnectError("éteint")
        if requete.url.path.endswith("/token/"):
            return httpx.Response(200, json={"access": self.jeton, "refresh": "r"})
        if requete.headers.get("Authorization") != f"Bearer {self.jeton}":
            return httpx.Response(401)
        return httpx.Response(200, json=self.proches if "nearby" in requete.url.path else self.estime)


def _lieux(serveur):
    return LieuxPermaGuild("http://permaguild.test/", "service", "x", transport=httpx.MockTransport(serveur))


def test_climat_repris_mais_zone_de_permadesign():
    c = asyncio.run(ClimatPermaGuild(_lieux(Serveur())).caracteriser(*ICI))
    assert (c.precipitations_mm, c.temperature_moyenne_c, c.rusticite_usda) == (714, 12, "9a")
    # Le régime des pluies dépend de ce nom.
    assert c.zone == asyncio.run(ClimatMock().caracteriser(*ICI)).zone
    assert c.source == "PermaGuild (NASA POWER)"


def test_le_releve_le_plus_proche_prime_sur_l_estimation():
    proches = [
        {"distance_km": 1.2, "values": _valeurs("measured", ph=7.1, drainage="poor")},
        {"distance_km": 3.0, "values": _valeurs("observed", ph=5.0, soil_depth_cm=45)},
    ]
    s = asyncio.run(PedologiePermaGuild(_lieux(Serveur(proches))).caracteriser(*ICI))
    assert (s.ph, s.drainage, s.profondeur_cm, s.texture) == (7.1, "faible", 45, "limoneuse")
    assert s.source == "PermaGuild (SoilGrids, relevé à 1,2 km, relevé à 3 km), 3 valeurs d’après la région"


def test_une_estimation_voisine_n_est_pas_un_releve():
    proches = [{"distance_km": 1, "values": _valeurs("estimated", "SoilGrids", ph=4.0)}]
    assert asyncio.run(PedologiePermaGuild(_lieux(Serveur(proches))).caracteriser(*ICI)).ph == 6.4


def test_jeton_expire_et_lieu_demande_une_seule_fois():
    serveur = Serveur()
    lieux = _lieux(serveur)

    async def scenario():
        await asyncio.gather(
            ClimatPermaGuild(lieux).caracteriser(*ICI), PedologiePermaGuild(lieux).caracteriser(*ICI))
        assert len(serveur.appels) == 3  # connexion, relevés proches, estimation
        serveur.jeton = "j2"
        return await ClimatPermaGuild(lieux).caracteriser(48.0, 2.0, None)

    assert asyncio.run(scenario()).precipitations_mm == 714


@pytest.mark.parametrize("cas", ["panne", "service muet"])
def test_secours_provisoire_puis_vraie_valeur(session, cas):
    """Sans réponse, l'estimation locale sert mais n'est pas gardée pour de bon."""
    serveur = Serveur()
    if cas == "panne":
        serveur.panne = True
    else:
        serveur.estime = {"values": {"provenance": {}}, "unavailable": ["climate", "soil"]}
    lieux = _lieux(serveur)
    port = ClimatPermaGuild(lieux)
    t = Terrain(nom="T", ancrage_lat=ICI[0], ancrage_lon=ICI[1])
    session.add(t)
    session.flush()
    assert asyncio.run(caracterisations.obtenir(session, t, "climat", port)).source == SOURCE_SECOURS
    serveur.panne, serveur.estime, lieux._pause_jusqu_a = False, ESTIME, 0
    lieux._verrou = asyncio.Lock()
    assert asyncio.run(caracterisations.obtenir(session, t, "climat", port)).precipitations_mm == 714


def test_activer_permaguild_refait_les_estimations_gardees(session):
    t = Terrain(nom="T", ancrage_lat=ICI[0], ancrage_lon=ICI[1])
    session.add(t)
    session.flush()
    assert asyncio.run(caracterisations.obtenir(session, t, "climat", ClimatMock())).source == "estimation"
    serveur = Serveur()
    port = ClimatPermaGuild(_lieux(serveur))
    assert asyncio.run(caracterisations.obtenir(session, t, "climat", port)).source.startswith("PermaGuild")
    n = len(serveur.appels)
    asyncio.run(caracterisations.obtenir(session, t, "climat", port))
    assert len(serveur.appels) == n  # en cache
