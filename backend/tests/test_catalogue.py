import pytest

from app.services.catalogue import valider_primitive
from app.services.erreurs import ValidationMetierError


@pytest.mark.parametrize("primitive", ["point", "cercle", "polygone"])
def test_guilde_accepte_trois_primitives(primitive):
    valider_primitive("guilde", primitive, primitive)


@pytest.mark.parametrize("primitive", ["cercle", "ellipse", "polygone"])
def test_mare_accepte_trois_primitives(primitive):
    valider_primitive("mare", primitive, primitive)


def test_poulailler_accepte_polygone():
    valider_primitive("poulailler", "polygone", "polygone")


def test_chemin_accepte_ligne():
    valider_primitive("chemin", "ligne", "ligne")


@pytest.mark.parametrize("primitive", ["point", "ligne"])
def test_mare_refuse_point_et_ligne(primitive):
    with pytest.raises(ValidationMetierError):
        valider_primitive("mare", primitive, primitive)


def test_guilde_refuse_ellipse():
    with pytest.raises(ValidationMetierError):
        valider_primitive("guilde", "ellipse", "ellipse")


@pytest.mark.parametrize("primitive", ["point", "cercle", "ligne"])
def test_poulailler_refuse_les_autres_primitives(primitive):
    with pytest.raises(ValidationMetierError):
        valider_primitive("poulailler", primitive, primitive)


def test_guilde_refuse_ligne():
    with pytest.raises(ValidationMetierError):
        valider_primitive("guilde", "ligne", "ligne")


def test_geometrie_incoherente_avec_primitive_refusee():
    with pytest.raises(ValidationMetierError):
        valider_primitive("guilde", "cercle", "point")
