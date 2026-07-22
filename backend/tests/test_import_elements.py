import pytest

from app.adapters.import_permaguild_mock import PermaguildImportMock
from app.models import Scenario, Terrain
from app.schemas.imports import ImportElementIn, ImportRequest
from app.services import import_elements as service


@pytest.fixture
def scenario(session):
    terrain = Terrain(nom="T", ancrage_lat=47.6866, ancrage_lon=-0.8724, taille_cellule_m=0.4)
    session.add(terrain)
    session.flush()
    sc = Scenario(terrain_id=terrain.id, nom="S")
    session.add(sc)
    session.flush()
    return sc


def test_import_grille_defaut_element_libre(session, scenario):
    req = ImportRequest(
        systeme="grille",
        elements=[
            ImportElementIn(nom="P1", coords=[(5, -3)]),
            ImportElementIn(nom="Ligne", coords=[(0, 0), (2, 2)]),
            ImportElementIn(nom="Poly", coords=[(0, 0), (4, 0), (4, 4)]),
        ],
    )
    res = service.importer(session, scenario.id, req)
    assert len(res.crees) == 3
    assert res.avertissements == []
    types = {e.primitive_geometrique for e in res.crees}
    assert types == {"point", "ligne", "polygone"}
    assert all(e.type_catalogue == "element_libre" for e in res.crees)
    p = next(e for e in res.crees if e.nom == "P1")
    assert p.geometrie.x == 5 and p.geometrie.y == -3


def test_import_gps_converti_en_grille(session, scenario):
    # Le point à l'ancrage exact tombe sur (0,0) ; un décalage est converti.
    req = ImportRequest(
        systeme="gps",
        elements=[ImportElementIn(nom="Ancrage", coords=[(47.6866, -0.8724)])],
    )
    res = service.importer(session, scenario.id, req)
    assert len(res.crees) == 1
    g = res.crees[0].geometrie
    assert abs(g.x) < 0.01 and abs(g.y) < 0.01


def test_import_type_valide_et_incompatible(session, scenario):
    req = ImportRequest(
        systeme="grille",
        elements=[
            ImportElementIn(type="guilde", primitive="point", coords=[(1, 1)]),
            # 'mare' n'accepte pas 'point' → repli element_libre + avertissement.
            ImportElementIn(type="mare", primitive="point", coords=[(2, 2)]),
        ],
    )
    res = service.importer(session, scenario.id, req)
    assert res.crees[0].type_catalogue == "guilde"
    assert res.crees[1].type_catalogue == "element_libre"
    assert any("incompatible" in a for a in res.avertissements)


def test_import_cree_perspective_dedupliquee(session, scenario):
    from app.services import perspectives as ps

    def requete():
        return ImportRequest(
            systeme="grille",
            perspective_nom="Relevé terrain",
            elements=[ImportElementIn(nom="A", coords=[(1, 1)])],
        )

    r1 = service.importer(session, scenario.id, requete())
    assert r1.perspective == "Relevé terrain"
    r2 = service.importer(session, scenario.id, requete())
    assert r2.perspective == "Relevé terrain (2)"
    # Chaque perspective contient l'élément importé correspondant.
    perspectives = ps.lister(session, scenario.id)
    assert [len(p.element_ids) for p in perspectives] == [1, 1]


def test_import_perspective_nom_tronque(session, scenario):
    res = service.importer(
        session,
        scenario.id,
        ImportRequest(
            systeme="grille",
            perspective_nom="x" * 80,
            elements=[ImportElementIn(coords=[(1, 1)])],
        ),
    )
    assert len(res.perspective) == 40


def test_import_permaguild_mock(session, scenario):
    requete = PermaguildImportMock().recuperer(scenario.id)
    res = service.importer(session, scenario.id, requete)
    assert len(res.crees) == 3
    assert all(e.type_catalogue == "guilde" for e in res.crees)
    assert res.crees[0].reference_externe.startswith("PG-GUILD-")
