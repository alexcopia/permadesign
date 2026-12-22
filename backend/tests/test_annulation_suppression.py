"""Annuler une suppression rend l'élément tel qu'il était : aucune donnée perdue."""

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db import get_session
from app.main import app
from app.migrations import appliquer_migrations, config_alembic
from app.models import (
    Base,
    Element,
    ElementSupprime,
    GeometrieSnapshot,
    RendementSnapshot,
    Scenario,
    Terrain,
    maintenant,
)
from app.schemas.element import ElementCreate, RegrouperRequest
from app.schemas.geometrie import GeometriePoint
from app.seed import seed_si_vide
from app.services import elements as service
from app.services import modele_terrain, versions
from app.services.erreurs import IntrouvableError
from app.services.instantanes import en_ligne


@pytest.fixture
def scenario(session):
    terrain = Terrain(nom="T", ancrage_lat=47.0, ancrage_lon=-0.8)
    session.add(terrain)
    session.flush()
    s = Scenario(terrain_id=terrain.id, nom="S")
    session.add(s)
    session.flush()
    return s


def _point(session, scenario, nom="G", x=0):
    return service.creer_element(
        session,
        scenario.id,
        ElementCreate(
            type_catalogue="guilde",
            primitive_geometrique="point",
            geometrie=GeometriePoint(type="point", x=x, y=0),
            nom=nom,
        ),
    )


def _supprimer_puis_annuler(session, *ids):
    for i in ids:
        service.supprimer_element(session, i)
    session.expire_all()
    for i in reversed(ids):
        service.restaurer_element(session, i)
    session.expire_all()


# Valeur distincte pour chaque colonne : une colonne ajoutée au modèle et oubliée
# par la restauration ferait échouer la comparaison.
COMPLET = {
    "type_catalogue": "guilde",
    "categorie_erp": "GLD",
    "primitive_geometrique": "point",
    "geometrie": {"type": "point", "x": 1.5, "y": 2.5},
    "attributs": {"categorie_guilde": "nourriciere"},
    "nom": "Verger",
    "description": "Haut du terrain",
    "parent_id": None,
    "visible": False,
    "origine_id": 77,
    "couleur": "#112233",
    "texture": "feuillage",
    "texture_secondaire": "fruits",
    "couleur_secondaire": "#445566",
    "zone_permacole_id": 88,
    "zones_fonctionnelles_ids": [89, 90],
    "reference_externe": "guild_implantation:42",
    "reference_produit": "PRD-1",
    "references_competences": ["taille"],
    "source_externe": "releve.csv",
    "id_source_externe": "p-12",
    "coords_gps_source": [[47.1, -0.8, 52.0]],
}


def test_aucune_colonne_perdue(session, scenario):
    colonnes = {c.key for c in Element.__mapper__.column_attrs}
    assert set(COMPLET) == colonnes - {"id", "scenario_id", "terrain_id"}, "compléter COMPLET"
    e = Element(scenario_id=scenario.id, **COMPLET)
    session.add(e)
    session.flush()
    avant = en_ligne(e)
    _supprimer_puis_annuler(session, e.id)
    assert en_ligne(session.get(Element, avant["id"])) == avant


def test_releves_et_rendements_conserves_avec_leur_date(session, scenario):
    e = _point(session, scenario)
    ancien = maintenant() - timedelta(days=400)
    for k in range(2):
        session.add(GeometrieSnapshot(
            element_id=e.id, stade="verifie_terrain", geometrie={"type": "point", "x": k, "y": 0},
            source="permaguild", coords_gps=[[47.0, -0.8]], timestamp=ancien + timedelta(days=k),
        ))
        session.add(RendementSnapshot(
            element_id=e.id, valeur=10 + k, unite="kg/an", methode="manuel",
            parametres_utilises={"k": k}, timestamp=ancien + timedelta(days=k),
        ))
    session.flush()
    session.expire_all()

    def releves():
        return [
            [{k: v for k, v in en_ligne(s).items() if k != "id"} for s in session.scalars(
                select(m).where(m.element_id == e_id).order_by(m.timestamp))]
            for m in (GeometrieSnapshot, RendementSnapshot)
        ]

    e_id = e.id
    avant, sortie = releves(), service.serialiser(e)
    assert [len(r) for r in avant] == [2, 2]
    _supprimer_puis_annuler(session, e_id)
    assert releves() == avant
    apres = service.serialiser(session.get(Element, e_id))
    assert apres["dernier_rendement"].valeur == 11
    assert apres["derniere_capture"].geometrie == sortie["derniere_capture"].geometrie


@pytest.mark.parametrize("ordre", ["groupe_seul", "groupe_puis_enfant", "enfant_puis_groupe"])
def test_groupe_retrouve_ses_enfants(session, scenario, ordre):
    a, b = _point(session, scenario, "A"), _point(session, scenario, "B", x=4)
    g = service.regrouper(session, scenario.id, RegrouperRequest(element_ids=[a.id, b.id]))
    a_id, b_id, g_id = a.id, b.id, g.id
    ids = {"groupe_seul": [g_id], "groupe_puis_enfant": [g_id, a_id], "enfant_puis_groupe": [a_id, g_id]}
    _supprimer_puis_annuler(session, *ids[ordre])
    assert [session.get(Element, i).parent_id for i in (a_id, b_id)] == [g_id, g_id]


def test_enfant_deplace_entre_temps_non_repris(session, scenario):
    a, b, c = (_point(session, scenario, n, x) for n, x in (("A", 0), ("B", 4), ("C", 8)))
    g = service.regrouper(session, scenario.id, RegrouperRequest(element_ids=[a.id, b.id]))
    service.supprimer_element(session, g.id)
    autre = service.regrouper(session, scenario.id, RegrouperRequest(element_ids=[a.id, c.id]))
    service.restaurer_element(session, g.id)
    assert (a.parent_id, b.parent_id) == (autre.id, g.id)


def test_groupe_disparu_ne_laisse_pas_de_parent_fantome(session, scenario):
    a, b = _point(session, scenario, "A"), _point(session, scenario, "B", x=4)
    g = service.regrouper(session, scenario.id, RegrouperRequest(element_ids=[a.id, b.id]))
    service.supprimer_element(session, a.id)
    service.supprimer_element(session, g.id)
    assert service.restaurer_element(session, a.id).parent_id is None


def test_id_jamais_reattribue(session, scenario):
    # Sinon le nouvel élément hériterait des flux et commentaires du disparu, et
    # l'annulation tomberait sur un identifiant déjà pris.
    ancien = _point(session, scenario, "ancien").id
    service.supprimer_element(session, ancien)
    nouveau = _point(session, scenario, "nouveau").id
    assert nouveau != ancien
    assert service.restaurer_element(session, ancien).nom == "ancien"
    assert session.get(Element, nouveau).nom == "nouveau"


def test_annulation_ne_change_pas_la_conception(session, scenario):
    e = _point(session, scenario)
    e.couleur = "#112233"
    version = versions.creer_version(session, scenario, "V")
    service.supprimer_element(session, e.id)
    assert not versions.etat_identique(session, scenario, version)
    service.restaurer_element(session, e.id)
    assert versions.etat_identique(session, scenario, version)


def test_modele_du_terrain_recalcule(session, scenario):
    e = _point(session, scenario)
    modele_terrain.a_jour(session, scenario)
    assert not modele_terrain.a_jour(session, scenario)
    service.supprimer_element(session, e.id)
    service.restaurer_element(session, e.id)
    assert modele_terrain.a_jour(session, scenario)


def test_supprimer_restaurer_plusieurs_fois(session, scenario):
    i = _point(session, scenario).id
    for _ in range(3):
        _supprimer_puis_annuler(session, i)
    assert session.get(Element, i) is not None
    assert session.scalars(select(ElementSupprime)).all() == []
    with pytest.raises(IntrouvableError):  # rien à annuler
        service.restaurer_element(session, i)


def test_elements_supprimes_purges_apres_un_delai(session, scenario):
    a, b = _point(session, scenario, "A").id, _point(session, scenario, "B").id
    service.supprimer_element(session, a)
    session.get(ElementSupprime, a).supprime_le = (
        maintenant() - service.CONSERVATION_SUPPRIMES - timedelta(minutes=1)
    )
    session.flush()
    service.supprimer_element(session, b)
    assert session.scalars(select(ElementSupprime.element_id)).all() == [b]


# --- API : mêmes droits que la suppression ---------------------------------------


@pytest.fixture
def api():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    fabrique = sessionmaker(bind=engine, expire_on_commit=False)
    with fabrique() as s:
        seed_si_vide(s)

    def override():
        with fabrique() as s:
            yield s
            s.commit()

    app.dependency_overrides[get_session] = override
    client = TestClient(app)
    r = client.post("/auth/login", json={"email": "demo@permacopia.fr", "mot_de_passe": "demo1234"})
    client.headers["Authorization"] = f"Bearer {r.json()['token']}"
    yield client
    app.dependency_overrides.clear()


def test_tous_les_elements_de_la_demo_par_l_api(api):
    """Aller-retour complet, éléments préexistants du terrain compris."""
    assert api.post("/scenarios/1/verrou/acquerir").status_code == 200

    def etat():
        detail = api.get("/scenarios/1").json()
        # Les relevés changent d'id technique, pas de contenu.
        for e in detail["elements"]:
            for cle in ("derniere_capture", "dernier_rendement"):
                if e[cle]:
                    del e[cle]["id"]
        return {k: detail[k] for k in ("elements", "flux", "annotations", "perspectives")}

    avant = etat()
    ids = [e["id"] for e in avant["elements"]]
    assert any(e["terrain_id"] for e in avant["elements"])
    assert any(e["derniere_capture"] for e in avant["elements"])
    assert any(e["dernier_rendement"] for e in avant["elements"])
    for i in ids:
        assert api.delete(f"/elements/{i}").status_code == 204
    assert etat()["elements"] == []
    for i in reversed(ids):
        assert api.post(f"/elements/{i}/restore").status_code == 201
    assert etat() == avant


def test_restaurer_exige_le_stylo(api):
    api.post("/scenarios/1/verrou/acquerir")
    i = next(e["id"] for e in api.get("/scenarios/1").json()["elements"] if e["scenario_id"])
    api.delete(f"/elements/{i}")
    api.post("/scenarios/1/verrou/liberer")
    refus = api.post(f"/elements/{i}/restore").status_code
    api.post("/scenarios/1/verrou/acquerir")
    assert (refus, api.post(f"/elements/{i}/restore").status_code) == (409, 201)
    assert api.post(f"/elements/{i}/restore").status_code == 404  # déjà restauré


# --- Migration -------------------------------------------------------------------


def test_migration_conserve_les_elements_et_fige_les_ids():
    from alembic import command

    engine = create_engine("sqlite://")
    cfg = config_alembic()
    with engine.begin() as c:
        cfg.attributes["connection"] = c
        command.upgrade(cfg, "0017")
        for i in (3, 8):
            c.execute(text(
                "INSERT INTO elements (id, type_catalogue, categorie_erp, primitive_geometrique, geometrie,"
                " attributs, visible, zones_fonctionnelles_ids, references_competences, couleur)"
                " VALUES (:i, 'guilde', 'GLD', 'point', '{}', '{}', 1, '[]', '[]', '#112233')"
            ), {"i": i})
        avant = c.execute(text("SELECT * FROM elements")).mappings().all()
    appliquer_migrations(engine)
    with engine.begin() as c:
        assert c.execute(text("SELECT * FROM elements")).mappings().all() == avant
        c.execute(text("DELETE FROM elements WHERE id = 8"))
        c.execute(text(
            "INSERT INTO elements (type_catalogue, categorie_erp, primitive_geometrique, geometrie,"
            " attributs, visible, zones_fonctionnelles_ids, references_competences)"
            " VALUES ('guilde', 'GLD', 'point', '{}', '{}', 1, '[]', '[]')"
        ))
        assert c.execute(text("SELECT max(id) FROM elements")).scalar() == 9
