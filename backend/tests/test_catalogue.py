import pytest

from app.services.catalogue import obtenir_type, valider_attributs, valider_primitive
from app.services.erreurs import IntrouvableError, ValidationMetierError


@pytest.mark.parametrize("primitive", ["point", "cercle", "polygone"])
def test_guilde_accepte_trois_primitives(session, primitive):
    valider_primitive(obtenir_type(session, "guilde"), primitive, primitive)


@pytest.mark.parametrize("primitive", ["cercle", "ellipse", "polygone"])
def test_mare_accepte_trois_primitives(session, primitive):
    valider_primitive(obtenir_type(session, "mare"), primitive, primitive)


def test_poulailler_accepte_polygone(session):
    valider_primitive(obtenir_type(session, "poulailler"), "polygone", "polygone")


@pytest.mark.parametrize("primitive", ["point", "cercle", "ligne"])
def test_poulailler_refuse_les_autres_primitives(session, primitive):
    with pytest.raises(ValidationMetierError):
        valider_primitive(obtenir_type(session, "poulailler"), primitive, primitive)


def test_zone_permacole_polygone_seulement(session):
    type_zone = obtenir_type(session, "zone_permacole")
    assert type_zone.est_zone == "permacole"
    with pytest.raises(ValidationMetierError):
        valider_primitive(type_zone, "cercle", "cercle")


def test_element_libre_toutes_primitives(session):
    type_libre = obtenir_type(session, "element_libre")
    assert set(type_libre.primitives) == {"point", "cercle", "ellipse", "polygone", "ligne"}
    assert type_libre.fixe_toolbar


def test_type_inconnu(session):
    with pytest.raises(IntrouvableError):
        obtenir_type(session, "teleporteur")


def test_geometrie_incoherente_avec_primitive_refusee(session):
    with pytest.raises(ValidationMetierError):
        valider_primitive(obtenir_type(session, "guilde"), "cercle", "point")


# --- Attributs typés (spec 5.1) ---------------------------------------------


def test_attributs_valides(session):
    valider_attributs(
        obtenir_type(session, "mare"), {"profondeur_m": 1.2, "permanente": True}
    )
    valider_attributs(obtenir_type(session, "chemin"), {"revetement": "paillage"})
    valider_attributs(obtenir_type(session, "guilde"), {"guilde_modele": 3})


def test_attribut_inconnu_rejete(session):
    with pytest.raises(ValidationMetierError):
        valider_attributs(obtenir_type(session, "mare"), {"couleur_eau": "bleue"})


def test_attribut_mauvais_type_rejete(session):
    with pytest.raises(ValidationMetierError):
        valider_attributs(obtenir_type(session, "mare"), {"profondeur_m": "profonde"})
    with pytest.raises(ValidationMetierError):
        valider_attributs(obtenir_type(session, "mare"), {"permanente": "oui"})


def test_attribut_hors_enumeration_rejete(session):
    with pytest.raises(ValidationMetierError):
        valider_attributs(obtenir_type(session, "chemin"), {"revetement": "bitume"})


# --- Numéro de zone permacole : borné [0, 6], 2 décimales -------------------


def test_numero_zone_arrondi_a_deux_decimales(session):
    zone = obtenir_type(session, "zone_permacole")
    assert valider_attributs(zone, {"numero_zone": 2.5678})["numero_zone"] == 2.57
    assert valider_attributs(zone, {"numero_zone": 3.999})["numero_zone"] == 4.0
    # Une valeur déjà propre reste inchangée.
    assert valider_attributs(zone, {"numero_zone": 3.5})["numero_zone"] == 3.5


def test_numero_zone_borne_entre_0_et_6(session):
    zone = obtenir_type(session, "zone_permacole")
    assert valider_attributs(zone, {"numero_zone": -3})["numero_zone"] == 0
    assert valider_attributs(zone, {"numero_zone": 12})["numero_zone"] == 6
    # Bornage après arrondi : 6.006 -> 6.01 -> 6.
    assert valider_attributs(zone, {"numero_zone": 6.006})["numero_zone"] == 6


def test_numero_zone_non_nombre_rejete(session):
    with pytest.raises(ValidationMetierError):
        valider_attributs(obtenir_type(session, "zone_permacole"), {"numero_zone": "trois"})
