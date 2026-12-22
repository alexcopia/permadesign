"""Catégories ERP par défaut (spec 4) : éléments naturels du terrain en CMP,
zones toujours en GNR."""

import pytest
from alembic import command
from sqlalchemy import create_engine, select, text

from app.migrations import appliquer_migrations, config_alembic
from app.models import Element, Scenario, Terrain, TypeCatalogue
from app.schemas.element import ElementCreate, ElementUpdate
from app.seed import seed_si_vide
from app.services import elements as service

NATURELS = {
    "source": {"type": "point", "x": 0, "y": 0},
    "ruisseau": {"type": "ligne", "points": [[0, 0], [5, 5]], "mode": "courbe"},
    "ligne_niveau": {"type": "ligne", "points": [[0, 0], [5, 5]], "mode": "courbe"},
    "fleche_pente": {"type": "ligne", "points": [[0, 0], [5, 5]], "mode": "angulaire"},
    "zone_pentue": {"type": "polygone", "points": [[0, 0], [5, 0], [5, 5]], "rayon_angles": 0},
}
CARRE = {"type": "polygone", "points": [[0, 0], [9, 0], [9, 9], [0, 9]], "rayon_angles": 0}


@pytest.fixture
def scenario(session):
    terrain = Terrain(nom="T", ancrage_lat=47.0, ancrage_lon=-0.8)
    session.add(terrain)
    session.flush()
    s = Scenario(terrain_id=terrain.id, nom="S")
    session.add(s)
    session.flush()
    return s


def _creer(session, scenario, type_, geometrie, **autres):
    return service.creer_element(session, scenario.id, ElementCreate(
        type_catalogue=type_, primitive_geometrique=geometrie["type"], geometrie=geometrie, **autres
    ))


@pytest.mark.parametrize("type_", NATURELS)
def test_element_naturel_preexistant_par_defaut(session, scenario, type_):
    e = _creer(session, scenario, type_, NATURELS[type_])
    assert e.categorie_erp == "CMP"
    # Simple défaut : une source aménagée reste reclassable.
    service.modifier_element(session, e.id, ElementUpdate(categorie_erp="WRK"))
    assert e.categorie_erp == "WRK"


@pytest.mark.parametrize("type_", ["zone_permacole", "zone_fonctionnelle"])
def test_zone_toujours_gnr(session, scenario, type_):
    z = _creer(session, scenario, type_, CARRE, categorie_erp="WRK")
    assert z.categorie_erp == "GNR"
    service.modifier_element(session, z.id, ElementUpdate(categorie_erp="CMP", nom="Z"))
    assert (z.categorie_erp, z.nom) == ("GNR", "Z")


def test_element_libre_type_en_zone(session, scenario):
    e = _creer(session, scenario, "element_libre", CARRE, categorie_erp="WRK")
    service.modifier_element(
        session, e.id, ElementUpdate(type_catalogue="zone_fonctionnelle", categorie_erp="WRK")
    )
    assert e.categorie_erp == "GNR"


def test_demo_conforme_au_catalogue(session):
    seed_si_vide(session)
    defauts = {t.slug: t.categorie_erp_defaut for t in session.scalars(select(TypeCatalogue))}
    ecarts = [
        (e.nom, e.categorie_erp)
        for e in session.scalars(select(Element).where(Element.scenario_id.is_not(None)))
        if e.categorie_erp != defauts[e.type_catalogue]
    ]
    assert ecarts == []


def test_migration_reprend_l_ancien_defaut_seulement():
    engine = create_engine("sqlite://")
    cfg = config_alembic()
    elements = [
        ("source", "GNR", "CMP"),
        ("ruisseau", "WRK", "WRK"),  # choisi par l'utilisateur
        ("fleche_pente", "ELT", "ELT"),
        ("element_libre", "GNR", "GNR"),
        ("zone_permacole", "WRK", "GNR"),
    ]
    with engine.begin() as c:
        cfg.attributes["connection"] = c
        command.upgrade(cfg, "0018")
        colonnes = {r[1]: r[2] for r in c.execute(text("PRAGMA table_info(types_catalogue)")) if r[3]}
        for slug, _, _ in elements:
            valeurs = {k: ("[]" if t == "JSON" else 0 if t == "BOOLEAN" else "x") for k, t in colonnes.items()}
            valeurs |= {"slug": slug, "categorie_erp_defaut": "GNR",
                        "est_zone": "permacole" if slug == "zone_permacole" else None}
            c.execute(text(
                f"INSERT INTO types_catalogue ({', '.join(valeurs)}) VALUES ({', '.join(':' + k for k in valeurs)})"
            ), valeurs)
        for i, (slug, avant, _) in enumerate(elements, 1):
            c.execute(text(
                "INSERT INTO elements (id, type_catalogue, categorie_erp, primitive_geometrique, geometrie,"
                " attributs, visible, zones_fonctionnelles_ids, references_competences)"
                " VALUES (:i, :s, :c, 'point', '{}', '{}', 1, '[]', '[]')"
            ), {"i": i, "s": slug, "c": avant})
    appliquer_migrations(engine)
    with engine.connect() as c:
        assert [r[0] for r in c.execute(text("SELECT categorie_erp FROM elements ORDER BY id"))] == [
            apres for _, _, apres in elements
        ]
        defauts = dict(c.execute(text("SELECT slug, categorie_erp_defaut FROM types_catalogue")).all())
    assert defauts == {"source": "CMP", "ruisseau": "CMP", "fleche_pente": "CMP",
                       "element_libre": "GNR", "zone_permacole": "GNR"}
