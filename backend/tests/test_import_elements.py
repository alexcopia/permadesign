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
    g = res.crees[0]
    # Guilde implantée liée par son identité ERP (même écosystème que
    # PermaGuild), modèle du catalogue en attribut.
    assert g.reference_externe == "guild_implantation:101"
    assert g.source_externe is None
    assert g.attributs["guilde_modele"] == 1
    # Position réelle conservée en relevé terrain, avec le GPS brut.
    assert g.derniere_capture is not None and g.derniere_capture.coords_gps == [[47.68668, -0.87232]]
    assert res.releves == 3


def test_reimport_permaguild_idempotent(session, scenario):
    service.importer(session, scenario.id, PermaguildImportMock().recuperer(scenario.id))
    res = service.importer(session, scenario.id, PermaguildImportMock().recuperer(scenario.id))
    assert (len(res.crees), len(res.mis_a_jour), res.inchanges, res.releves) == (0, 0, 3, 0)
    from app.services import perspectives as ps

    # Perspective réutilisée, pas de « PermaGuild (2) ».
    assert [p.nom for p in ps.lister(session, scenario.id)] == ["PermaGuild"]


def _releve(coords, mode="esquisse", **kw):
    return ImportRequest(
        systeme="grille",
        source="releve-2026",
        mode=mode,
        elements=[ImportElementIn(id_source="P1", coords=coords, **kw)],
    )


def test_reimport_esquisse_met_a_jour_l_element_lie(session, scenario):
    cree = service.importer(session, scenario.id, _releve([(1, 1)], nom="Arbre")).crees[0]
    res = service.importer(session, scenario.id, _releve([(2, 3)], nom="Arbre remarquable"))
    assert res.crees == [] and len(res.mis_a_jour) == 1
    maj = res.mis_a_jour[0]
    assert maj.id == cree.id
    assert (maj.geometrie.x, maj.geometrie.y) == (2, 3)
    assert maj.nom == "Arbre remarquable"
    # Sans source : comportement historique, toujours une création.
    sans_source = ImportRequest(systeme="grille", elements=[ImportElementIn(id_source="P1", coords=[(1, 1)])])
    assert len(service.importer(session, scenario.id, sans_source).crees) == 1


def test_releve_terrain_n_ecrase_pas_l_esquisse(session, scenario):
    cree = service.importer(session, scenario.id, _releve([(1, 1)])).crees[0]
    res = service.importer(session, scenario.id, _releve([(1.5, 1.2)], mode="releve_terrain"))
    assert res.releves == 1 and res.mis_a_jour[0].id == cree.id
    lie = res.mis_a_jour[0]
    assert (lie.geometrie.x, lie.geometrie.y) == (1, 1)  # esquisse intacte
    assert (lie.derniere_capture.geometrie.x, lie.derniere_capture.geometrie.y) == (1.5, 1.2)
    # Même relevé rejoué : aucune nouvelle capture.
    res2 = service.importer(session, scenario.id, _releve([(1.5, 1.2)], mode="releve_terrain"))
    assert (res2.releves, res2.inchanges) == (0, 1)


def test_reimport_primitive_differente_ignoree(session, scenario):
    service.importer(session, scenario.id, _releve([(1, 1)]))
    res = service.importer(session, scenario.id, _releve([(1, 1), (2, 2), (3, 1)]))
    assert res.crees == [] and res.mis_a_jour == []
    assert any("primitive" in a for a in res.avertissements)


def test_import_gps_conserve_coordonnees_et_altitude(session, scenario):
    req = ImportRequest(
        systeme="gps",
        source="rtk",
        elements=[ImportElementIn(id_source="B1", coords=[(47.6866, -0.8724, 43.7)])],
    )
    el = service.importer(session, scenario.id, req).crees[0]
    assert el.coords_gps_source == [[47.6866, -0.8724, 43.7]]
    assert el.primitive_geometrique == "point"


def test_variante_synchronisee_par_reference_erp(session, scenario):
    """La variante garde les références ERP : un relevé PermaGuild met à jour
    sa guilde liée (même objet réel) sans créer de doublon."""
    from app.services import scenarios as scenarios_service

    service.importer(session, scenario.id, PermaguildImportMock().recuperer(scenario.id))
    variante = scenarios_service.dupliquer_scenario(session, scenario.id, "Variante")
    assert sorted(e.reference_externe for e in variante.elements) == [
        "guild_implantation:101",
        "guild_implantation:102",
        "guild_implantation:103",
    ]
    deplace = ImportRequest(
        systeme="gps",
        source="permaguild",
        mode="releve_terrain",
        elements=[
            ImportElementIn(
                reference_externe="guild_implantation:101",
                primitive="point",
                coords=[(47.68670, -0.87230)],
            )
        ],
    )
    res = service.importer(session, variante.id, deplace)
    assert (len(res.crees), len(res.mis_a_jour), res.releves) == (0, 1, 1)
    assert res.mis_a_jour[0].id in {e.id for e in variante.elements}


def test_livraison_guildes_importees_gardent_leur_reference(session, scenario):
    """Guildes implantées importées : objets ERP existants, aucune nouvelle
    référence à la livraison."""
    from app.adapters.livraison_erp_mock import LivraisonErpMock
    from app.services import livraison as livraison_service

    service.importer(session, scenario.id, PermaguildImportMock().recuperer(scenario.id))
    references = {e.id: e.reference_externe for e in scenario.elements}
    port = LivraisonErpMock()
    version, _ = livraison_service.preparer(session, scenario.id, port, "p@x.y", "simulation-1")
    res = livraison_service.enregistrer(
        session, version, port.livrer(livraison_service.livrable(session, version, "simulation-1", "pdl_x"), "p@x.y"), "pdl_x"
    )
    guildes = {eid for eid, ref in references.items() if (ref or "").startswith("guild_implantation:")}
    assert guildes
    assert not {str(g) for g in guildes} & set(res["references_attribuees"])
    assert all(e.reference_externe == references[e.id] for e in scenario.elements if e.id in guildes)
