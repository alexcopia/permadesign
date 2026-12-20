import asyncio

import pytest

from app.adapters.climat_mock import ClimatMock

from test_mnt import _auth, api  # noqa: F401 (fixture)


def _climat(lat, lon, alt=None):
    return asyncio.run(ClimatMock().caracteriser(lat, lon, alt))


@pytest.mark.parametrize(
    "lat, lon, zone",
    [
        (47.6866, -0.8724, "Océanique altéré"),  # Anjou
        (48.1, -3.5, "Océanique franc"),  # Bretagne
        (43.6, 3.9, "Méditerranéen"),  # Montpellier
        (48.6, 7.7, "Semi-continental"),  # Strasbourg
        (44.8, -0.6, "Océanique aquitain"),  # Bordeaux
    ],
)
def test_zones_france(lat, lon, zone):
    assert _climat(lat, lon).zone == zone


def test_altitude_refroidit_et_bascule_en_montagne():
    plaine = _climat(45.9, 6.1, 400)
    montagne = _climat(45.9, 6.1, 1500)
    assert montagne.zone == "Montagnard"
    assert montagne.temperature_moyenne_c < plaine.temperature_moyenne_c
    assert montagne.jours_de_gel > plaine.jours_de_gel


def test_rusticite_plus_douce_en_mediterranee():
    assert _climat(43.6, 3.9).rusticite_usda > _climat(48.6, 7.7).rusticite_usda


def test_api_climat(api):  # noqa: F811
    h = _auth(api, "p@x.y")
    autre = _auth(api, "a@x.y")
    t = api.post("/terrains", json={"nom": "T", "ancrage_lat": 47.6866, "ancrage_lon": -0.8724}, headers=h).json()
    r = api.get(f"/terrains/{t['id']}/climat", headers=h)
    assert r.status_code == 200
    c = r.json()
    assert c["zone"] == "Océanique altéré" and c["source"] == "estimation"
    # Altitude moyenne du relief (mock) importé à la création.
    assert c["altitude_m"] is not None
    assert api.get(f"/terrains/{t['id']}/climat", headers=autre).status_code == 403
