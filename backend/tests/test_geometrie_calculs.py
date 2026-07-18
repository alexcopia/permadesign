import math

import pytest

from app.schemas.geometrie import (
    GeometrieCercle,
    GeometrieLigne,
    GeometriePoint,
    GeometriePolygone,
)
from app.services.geometrie import (
    aire,
    calculer_ecart,
    distance_vol_oiseau,
    echantillonner_ligne,
    longueur,
    point_reference,
)


def test_point_reference_par_primitive():
    assert point_reference(GeometriePoint(type="point", x=1, y=2)) == (1, 2)
    assert point_reference(
        GeometrieCercle(type="cercle", centre_x=3, centre_y=4, rayon=1)
    ) == (3, 4)
    cx, cy = point_reference(
        GeometriePolygone(type="polygone", points=[[0, 0], [4, 0], [4, 4], [0, 4]])
    )
    assert (round(cx, 6), round(cy, 6)) == (2, 2)
    # Milieu à mi-longueur pour la ligne (spec 7.1).
    mx, my = point_reference(GeometrieLigne(type="ligne", points=[[0, 0], [10, 0]]))
    assert (round(mx, 6), round(my, 6)) == (5, 0)


def test_echantillonnage_courbe():
    points = [[0, 0], [5, 5], [10, 0]]
    angulaire = echantillonner_ligne(points, "angulaire")
    assert angulaire == [(0, 0), (5, 5), (10, 0)]
    courbe = echantillonner_ligne(points, "courbe")
    assert len(courbe) > len(points)
    assert courbe[0] == (0, 0) and courbe[-1] == (10, 0)
    # La courbe passe par les points de contrôle intermédiaires.
    assert any(math.hypot(x - 5, y - 5) < 1e-6 for x, y in courbe)


def test_longueur_ligne_courbe_plus_longue_que_corde():
    corde = GeometrieLigne(type="ligne", points=[[0, 0], [10, 0]], mode="angulaire")
    courbe = GeometrieLigne(type="ligne", points=[[0, 0], [5, 5], [10, 0]], mode="courbe")
    assert longueur(corde) == pytest.approx(10)
    assert longueur(courbe) > 10


def test_aire_cercle():
    assert aire(GeometrieCercle(type="cercle", centre_x=0, centre_y=0, rayon=2)) == pytest.approx(
        math.pi * 4, rel=0.01
    )


def test_distance_vol_oiseau():
    a = GeometriePoint(type="point", x=0, y=0)
    b = GeometrieCercle(type="cercle", centre_x=3, centre_y=4, rayon=1)
    assert distance_vol_oiseau(a, b) == pytest.approx(5)


def test_ecart_point():
    ecart = calculer_ecart(
        GeometriePoint(type="point", x=0, y=0), GeometriePoint(type="point", x=3, y=4)
    )
    assert ecart["deplacement"] == pytest.approx(5)


def test_ecart_polygone_recouvrement():
    esquisse = GeometriePolygone(type="polygone", points=[[0, 0], [4, 0], [4, 4], [0, 4]])
    capture = GeometriePolygone(type="polygone", points=[[2, 0], [6, 0], [6, 4], [2, 4]])
    ecart = calculer_ecart(esquisse, capture)
    assert ecart["taux_recouvrement"] == pytest.approx(0.5)
    assert ecart["variation_aire"] == pytest.approx(0)
    assert ecart["deplacement"] == pytest.approx(2)
