"""Repères grille ↔ local ↔ GPS, rotation comprise (spec 3.2)."""

import math
from types import SimpleNamespace

import pytest

from app.services.reperes import gps_vers_local, grille_vers_local, local_vers_gps, local_vers_grille
from app.services.terrains import gps_point_vers_grille, grille_vers_gps


def test_rotation_nulle_est_vers_x_nord_vers_moins_y():
    assert grille_vers_local(10, 0, 0.5) == pytest.approx((5, 0))
    assert grille_vers_local(0, -10, 0.5) == pytest.approx((0, 5))


def test_rotation_suit_la_convention_de_la_boussole():
    # Nord de grille = (sin t, −cos t) : à t = 90°, le nord est vers +x.
    est, nord = grille_vers_local(1, 0, 1.0, 90)
    assert (est, nord) == pytest.approx((0, 1), abs=1e-12)


@pytest.mark.parametrize("rotation", [0, 30, -75, 180])
def test_aller_retour_grille_local(rotation):
    est, nord = grille_vers_local(12.3, -4.5, 0.4, rotation)
    assert local_vers_grille(est, nord, 0.4, rotation) == pytest.approx((12.3, -4.5))
    # Les distances sont conservées par la rotation.
    assert math.hypot(est, nord) == pytest.approx(0.4 * math.hypot(12.3, -4.5))


def test_aller_retour_local_gps():
    lat, lon = local_vers_gps(120.0, -35.0, 47.6866, -0.8724)
    assert gps_vers_local(lat, lon, 47.6866, -0.8724) == pytest.approx((120.0, -35.0))


@pytest.mark.parametrize("rotation", [0, 25])
def test_aller_retour_terrain(rotation):
    terrain = SimpleNamespace(ancrage_lat=47.6866, ancrage_lon=-0.8724, taille_cellule_m=0.4, rotation_deg=rotation)
    lat, lon = grille_vers_gps(20, 7, terrain)
    assert gps_point_vers_grille(lat, lon, terrain) == pytest.approx([20, 7], abs=0.01)
