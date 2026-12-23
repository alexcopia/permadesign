"""Chevauchement de zones permacoles : soustraire, abouter, ou zone intermédiaire."""

import pytest
from shapely.geometry import Polygon, box
from sqlalchemy import select

from app.models import Element, Signalement
from app.schemas.element import ElementCreate, ElementUpdate
from app.schemas.geometrie import GeometriePoint, GeometriePolygone
from app.services import elements as elements_service
from app.services import signalements as signalements_service
from app.services.decoupe_zones import morceaux, partager
from app.services.erreurs import ValidationMetierError
from app.services.geometrie import forme_shapely
from app.services.zones import _geo

from test_zones import _preparer, _zone

GRANDE = [[0, 0], [20, 0], [20, 20], [0, 20]]
PETITE = [[5, 5], [9, 5], [9, 9], [5, 9]]


def _forme(zone):
    return forme_shapely(_geo(zone))


def _signalements(session):
    return session.scalars(
        select(Signalement).where(Signalement.type == "chevauchement_zones", Signalement.statut == "en_attente")
    ).all()


def _deplacer(session, zone, points):
    geometrie = GeometriePolygone(type="polygone", points=points)
    elements_service.modifier_element(session, zone.id, ElementUpdate(geometrie=geometrie))


@pytest.mark.parametrize(
    "a, b",
    [
        (box(0, 0, 10, 10), box(6, 0, 16, 10)),  # côte à côte
        (box(0, 0, 10, 10), box(6, 4, 16, 14)),  # par un coin
        (box(0, 0, 10, 10), box(3, 6, 7, 16)),  # l'une entre dans l'autre
        # Chevauchement en équerre, puis en peigne : la limite doit en suivre les coudes.
        (Polygon([(0, 0), (12, 0), (12, 3), (3, 3), (3, 12), (0, 12)]), Polygon([(1, 1), (20, 1), (20, 20), (1, 20)])),
        (
            Polygon([(0, 0), (20, 0), (20, 9), (15, 9), (15, 3), (12, 3), (12, 9), (8, 9), (8, 3), (4, 3), (4, 9), (0, 9)]),
            box(-1, 2, 21, 15),
        ),
        # Deux chevauchements séparés.
        (Polygon([(0, 0), (20, 0), (20, 8), (14, 8), (14, 3), (6, 3), (6, 8), (0, 8)]), box(-1, 6, 21, 15)),
    ],
)
def test_partager_en_deux_moities(a, b):
    commun = a.intersection(b).area
    x, y = partager(a, b)
    assert x.intersection(y).area == pytest.approx(0, abs=1e-4)
    assert x.union(y).area == pytest.approx(a.union(b).area, abs=1e-3)
    assert a.area - x.area == pytest.approx(commun / 2, rel=0.01)
    assert b.area - y.area == pytest.approx(commun / 2, rel=0.01)
    assert len(morceaux(x)) == len(morceaux(y)) == 1


def test_abouter_deux_zones(session):
    scenario = _preparer(session)
    a = _zone(session, scenario.id, [[0, 0], [10, 0], [10, 10], [0, 10]], 1, "A")
    b = _zone(session, scenario.id, [[6, 0], [16, 0], [16, 10], [6, 10]], 2, "B")
    (signalement,) = _signalements(session)
    assert signalements_service.decrire(session, signalement).solutions == ["intermediaire", "abouter"]

    signalements_service.resoudre(session, signalement.id, "appliquer", "abouter")
    assert _forme(a).equals(box(0, 0, 8, 10)) and _forme(b).equals(box(8, 0, 16, 10))
    assert len(session.scalars(select(Element).where(Element.type_catalogue == "zone_permacole")).all()) == 2
    _deplacer(session, a, [[0, 0], [8, 0], [8, 10], [0, 10]])
    assert _signalements(session) == []  # bord à bord : plus de chevauchement


def test_abouter_sans_sommets_confondus(session):
    scenario = _preparer(session)
    a = _zone(session, scenario.id, [[14, 0], [20, 0], [21, 6], [14, 7]], 1)
    b = _zone(session, scenario.id, [[18, 2], [25, 1], [25, 9], [17, 8]], 4)
    signalements_service.resoudre(session, _signalements(session)[0].id, "appliquer", "abouter")
    for zone in (a, b):
        points = zone.geometrie["points"]
        assert all(p != points[i - 1] for i, p in enumerate(points))


def test_zones_en_croix_seulement_intermediaire(session):
    scenario = _preparer(session)
    _zone(session, scenario.id, [[0, 4], [12, 4], [12, 8], [0, 8]], 1)
    _zone(session, scenario.id, [[4, 0], [8, 0], [8, 12], [4, 12]], 2)
    (signalement,) = _signalements(session)
    assert signalements_service.decrire(session, signalement).solutions == ["intermediaire"]
    with pytest.raises(ValidationMetierError):
        signalements_service.resoudre(session, signalement.id, "appliquer", "abouter")
    assert signalement.statut == "en_attente"


@pytest.mark.parametrize("petite_dabord", [True, False])
def test_soustraire_de_la_zone_qui_contient_l_autre(session, petite_dabord):
    scenario = _preparer(session)
    if petite_dabord:
        petite, grande = _zone(session, scenario.id, PETITE, 1), _zone(session, scenario.id, GRANDE, 3)
    else:
        grande, petite = _zone(session, scenario.id, GRANDE, 3), _zone(session, scenario.id, PETITE, 1)
    (signalement,) = _signalements(session)
    decrit = signalements_service.decrire(session, signalement)
    assert (decrit.solutions, decrit.zone_englobante_id) == (["soustraire"], grande.id)

    signalements_service.resoudre(session, signalement.id, "appliquer")
    assert _forme(grande).equals(Polygon(GRANDE, [PETITE]))
    assert petite.geometrie["points"] == PETITE or _forme(petite).equals(Polygon(PETITE))
    assert "trous" not in petite.geometrie
    guilde = ElementCreate(
        type_catalogue="guilde", primitive_geometrique="point", geometrie=GeometriePoint(type="point", x=7, y=7)
    )
    assert elements_service.creer_element(session, scenario.id, guilde).zone_permacole_id == petite.id


def test_deux_zones_dans_une_grande(session):
    scenario = _preparer(session)
    _zone(session, scenario.id, PETITE, 1)
    _zone(session, scenario.id, [[12, 12], [16, 12], [16, 16], [12, 16]], 2)
    grande = _zone(session, scenario.id, GRANDE, 3)
    signalements = _signalements(session)
    assert len(signalements) == 2
    for s in signalements:
        signalements_service.resoudre(session, s.id, "appliquer", "soustraire")
    assert len(grande.geometrie["trous"]) == 2 and _forme(grande).area == 400 - 16 - 16


def test_le_trou_suit_la_petite_zone(session):
    scenario = _preparer(session)
    grande, petite = _zone(session, scenario.id, GRANDE, 3), _zone(session, scenario.id, PETITE, 1)
    signalements_service.resoudre(session, _signalements(session)[0].id, "appliquer")
    deplacee = [[7, 5], [11, 5], [11, 9], [7, 9]]
    _deplacer(session, petite, deplacee)
    signalements_service.resoudre(session, _signalements(session)[0].id, "appliquer", "soustraire")
    assert _forme(grande).equals(Polygon(GRANDE, [deplacee]))


def test_trou_sorti_de_la_zone_abandonne(session):
    scenario = _preparer(session)
    grande = _zone(session, scenario.id, GRANDE, 3)
    reduite = GeometriePolygone(type="polygone", points=[[0, 0], [7, 0], [7, 20], [0, 20]], trous=[PETITE])
    elements_service.modifier_element(session, grande.id, ElementUpdate(geometrie=reduite))
    assert "trous" not in grande.geometrie


def test_trous_reserves_aux_zones_permacoles(session):
    data = ElementCreate(
        type_catalogue="mare",
        primitive_geometrique="polygone",
        geometrie=GeometriePolygone(type="polygone", points=GRANDE, trous=[PETITE]),
    )
    with pytest.raises(ValidationMetierError):
        elements_service.creer_element(session, _preparer(session).id, data)


def test_chevauchement_disparu_sans_solution(session):
    scenario = _preparer(session)
    zone = _zone(session, scenario.id, PETITE, 1)
    _zone(session, scenario.id, GRANDE, 3)
    _deplacer(session, zone, [[30, 0], [34, 0], [34, 4]])
    assert signalements_service.decrire(session, _signalements(session)[0]).solutions == []


def test_zone_intermediaire_sur_une_troisieme_est_signalee(session):
    scenario = _preparer(session)
    for i, x in enumerate((0, 6, 7)):
        _zone(session, scenario.id, [[x, 0], [x + 10, 0], [x + 10, 10], [x, 10]], i + 1, f"Z{i + 1}")
    premier = next(s for s in _signalements(session) if s.proposition["numero_propose"] == 1.5)
    signalements_service.resoudre(session, premier.id, "appliquer", "intermediaire")
    milieu = next(z for z in session.scalars(select(Element)) if (z.attributs or {}).get("numero_zone") == 1.5)
    assert any(s.element_id == milieu.id for s in _signalements(session))
