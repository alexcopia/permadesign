import pytest
from pydantic import TypeAdapter, ValidationError

from app.schemas.geometrie import (
    Geometrie,
    GeometrieCercle,
    GeometrieEllipse,
    GeometrieLigne,
    GeometriePoint,
    GeometriePolygone,
)

adapter = TypeAdapter(Geometrie)


def test_point_valide():
    geo = adapter.validate_python({"type": "point", "x": 1.5, "y": -2})
    assert isinstance(geo, GeometriePoint)
    assert (geo.x, geo.y) == (1.5, -2)


def test_cercle_valide():
    geo = adapter.validate_python({"type": "cercle", "centre_x": 0, "centre_y": 0, "rayon": 3})
    assert isinstance(geo, GeometrieCercle)
    assert geo.rayon == 3


def test_ellipse_valide():
    geo = adapter.validate_python(
        {"type": "ellipse", "centre_x": 1, "centre_y": 2, "rayon_x": 3, "rayon_y": 1.5}
    )
    assert isinstance(geo, GeometrieEllipse)
    assert geo.rotation == 0.0


def test_ellipse_rotation_explicite():
    geo = adapter.validate_python(
        {"type": "ellipse", "centre_x": 0, "centre_y": 0, "rayon_x": 2, "rayon_y": 1, "rotation": 0.7}
    )
    assert isinstance(geo, GeometrieEllipse)
    assert geo.rotation == 0.7


def test_ellipse_rayon_manquant_rejetee():
    with pytest.raises(ValidationError):
        adapter.validate_python({"type": "ellipse", "centre_x": 0, "centre_y": 0, "rayon_x": 2})


def test_ellipse_rayon_negatif_rejetee():
    with pytest.raises(ValidationError):
        adapter.validate_python(
            {"type": "ellipse", "centre_x": 0, "centre_y": 0, "rayon_x": 2, "rayon_y": -1}
        )


def test_polygone_valide():
    geo = adapter.validate_python({"type": "polygone", "points": [[0, 0], [1, 0], [0, 1]]})
    assert isinstance(geo, GeometriePolygone)
    assert len(geo.points) == 3
    assert geo.rayon_angles == 0.0


def test_polygone_angles_arrondis():
    geo = adapter.validate_python(
        {"type": "polygone", "points": [[0, 0], [4, 0], [2, 3]], "rayon_angles": 0.8}
    )
    assert isinstance(geo, GeometriePolygone)
    assert geo.rayon_angles == 0.8


def test_polygone_rayon_angles_negatif_rejete():
    with pytest.raises(ValidationError):
        adapter.validate_python(
            {"type": "polygone", "points": [[0, 0], [1, 0], [0, 1]], "rayon_angles": -0.5}
        )


def test_ligne_valide():
    geo = adapter.validate_python({"type": "ligne", "points": [[0, 0], [5, 5]]})
    assert isinstance(geo, GeometrieLigne)
    assert len(geo.points) == 2


def test_polygone_deux_points_rejete():
    with pytest.raises(ValidationError):
        adapter.validate_python({"type": "polygone", "points": [[0, 0], [1, 1]]})


def test_ligne_un_point_rejetee():
    with pytest.raises(ValidationError):
        adapter.validate_python({"type": "ligne", "points": [[0, 0]]})


def test_cercle_sans_rayon_rejete():
    with pytest.raises(ValidationError):
        adapter.validate_python({"type": "cercle", "centre_x": 0, "centre_y": 0})


def test_cercle_rayon_negatif_rejete():
    with pytest.raises(ValidationError):
        adapter.validate_python({"type": "cercle", "centre_x": 0, "centre_y": 0, "rayon": -1})


def test_type_inconnu_rejete():
    with pytest.raises(ValidationError):
        adapter.validate_python({"type": "rectangle", "x": 0, "y": 0, "largeur": 2, "hauteur": 1})


def test_point_champs_manquants_rejete():
    with pytest.raises(ValidationError):
        adapter.validate_python({"type": "point", "x": 1})
