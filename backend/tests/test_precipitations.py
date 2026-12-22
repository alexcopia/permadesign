"""Pluies mensuelles du terrain : estimation, saisie, effet sur le climat (spec 11.4)."""

import pytest

from app.services import precipitations

from test_mnt import _auth, api  # noqa: F401 (fixture)


@pytest.mark.parametrize("zone", precipitations._REGIMES)
def test_estimation(zone):
    p = precipitations.estimer(zone, 800)
    assert sum(precipitations._REGIMES[zone]) == pytest.approx(100)
    assert sum(p.moyennes) == pytest.approx(800, abs=1)
    assert all(m < d < c for m, d, c in zip(p.moyennes, p.decennales, p.centennales))
    assert "800 mm/an" in p.reference and zone in p.reference


def test_quantiles_de_la_loi_gamma():
    # Forme 4 (écart type moitié de la moyenne) : quantiles exacts 1,670 et 2,511.
    assert precipitations._rapport_gamma(0.5, precipitations._U10) == pytest.approx(1.670, abs=0.005)
    assert precipitations._rapport_gamma(0.5, precipitations._U100) == pytest.approx(2.511, abs=0.01)


def test_zone_inconnue_et_climat_sans_pluie():
    assert precipitations.estimer("Tropical", 1200).moyennes == precipitations.estimer("Océanique altéré", 1200).moyennes
    assert precipitations.estimer("Océanique altéré", 0).centennales == [0] * 12


def _terrain(api, h):  # noqa: F811
    r = api.post("/terrains", json={"nom": "T", "ancrage_lat": 47.6866, "ancrage_lon": -0.8724}, headers=h)
    return f"/terrains/{r.json()['id']}"


SAISIE = {
    "moyennes": [70, 50, 50, 55, 60, 45, 50, 40, 55, 75, 75, 80.5],
    "decennales": [120] * 12,
    "centennales": [180] * 12,
    "reference": "Station voisine, 1991-2020 ; août corrigé à la main",
}


def test_saisie_reference_et_retour_a_l_estimation(api):  # noqa: F811
    h = _auth(api, "p@x.y")
    base = _terrain(api, h)
    estimees = api.get(f"{base}/precipitations", headers=h).json()
    annuelle = api.get(f"{base}/climat", headers=h).json()["precipitations_mm"]
    assert estimees["origine"] == "estimation" and estimees["maj_le"] is None
    assert sum(estimees["moyennes"]) == pytest.approx(annuelle, abs=1)

    r = api.put(f"{base}/precipitations", json=SAISIE, headers=h)
    assert r.status_code == 200, r.text
    lues = api.get(f"{base}/precipitations", headers=h).json()
    assert {c: lues[c] for c in SAISIE} == SAISIE
    assert lues["origine"] == "manuel" and lues["maj_le"]
    # La pluie annuelle du climat est celle des mois saisis.
    assert api.get(f"{base}/climat", headers=h).json()["precipitations_mm"] == 705.5

    assert api.post(f"{base}/precipitations/reestimer", headers=h).json() == estimees
    assert api.get(f"{base}/climat", headers=h).json()["precipitations_mm"] == annuelle


def test_l_estimation_suit_le_climat_saisi(api):  # noqa: F811
    h = _auth(api, "p@x.y")
    base = _terrain(api, h)
    climat = api.get(f"{base}/climat", headers=h).json()
    champs = ("zone", "code_koppen", "rusticite_usda", "temperature_moyenne_c", "jours_de_gel")
    saisi = {**{c: climat[c] for c in champs}, "zone": "Méditerranéen", "precipitations_mm": 600}
    assert api.put(f"{base}/climat", json=saisi, headers=h).status_code == 200
    p = api.get(f"{base}/precipitations", headers=h).json()
    assert sum(p["moyennes"]) == pytest.approx(600, abs=1)
    assert min(p["moyennes"]) == p["moyennes"][6]  # juillet


@pytest.mark.parametrize(
    "erreur",
    [{"moyennes": [50] * 11}, {"moyennes": [-1] + [50] * 11}, {"moyennes": [2000] * 12}, {"decennales": [None] * 12}],
)
def test_saisie_refusee(api, erreur):  # noqa: F811
    h = _auth(api, "p@x.y")
    base = _terrain(api, h)
    assert api.put(f"{base}/precipitations", json={**SAISIE, **erreur}, headers=h).status_code == 422
