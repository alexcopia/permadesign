"""Sécurité de l'API : accès refusé sans droit sur chaque route, connexion
(force brute, révocation des jetons), comptes de démo, valeurs dangereuses."""

import re

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import CONNEXION_FENETRE_S, CONNEXION_MAX_PAR_ADRESSE, CONNEXION_MAX_PAR_COMPTE
from app.db import get_session
from app.main import app
from app.models import (
    Annotation,
    Base,
    Commentaire,
    Element,
    ElementSupprime,
    Flux,
    Perspective,
    Signalement,
    TypeCatalogue,
    User,
)
from app.seed import seed_initial, seed_si_vide
from app.services import securite
from app.services.limitation import LimiteurConnexion, TropDeTentatives


@pytest.fixture
def fabrique():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    return sessionmaker(bind=engine, expire_on_commit=False)


@pytest.fixture
def api(fabrique):
    """API sur les données de démonstration (scénario 1 privé, propriétaire demo@)."""
    with fabrique() as s:
        seed_si_vide(s)

    def override():
        with fabrique() as s:
            yield s
            s.commit()

    app.dependency_overrides[get_session] = override
    yield TestClient(app)
    app.dependency_overrides.clear()


def _inscrire(api, email="intrus@x.y"):
    r = api.post("/auth/register", json={"email": email, "mot_de_passe": "motdepasse", "nom": "U"})
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def _connecter(api, email, mot_de_passe):
    return api.post("/auth/login", json={"email": email, "mot_de_passe": mot_de_passe})


def _demo(api):
    return {"Authorization": f"Bearer {_connecter(api, 'demo@permacopia.fr', 'demo1234').json()['token']}"}


# --- Chaque route refuse un compte sans droit ----------------------------------

ROUTES = [
    (methode.upper(), chemin)
    for chemin, operations in app.openapi()["paths"].items()
    for methode in operations
]
# Routes ouvertes : authentification, et import par jeton d'intégration.
SANS_COMPTE = {"/auth/login", "/auth/register", "/integrations/import"}
# Corps valides des routes dont la garde est dans le corps de la fonction (la
# validation du corps passe avant).
CORPS = {
    ("POST", "/terrains/{terrain_id}/zones-sol"): {
        "type_catalogue": "zone_sol", "primitive_geometrique": "polygone",
        "geometrie": {"type": "polygone", "points": [[0, 0], [1, 0], [1, 1]]},
    },
    ("POST", "/terrains/{terrain_id}/scenarios"): {"nom": "S"},
    ("POST", "/terrains/{terrain_id}/terrains-integres"): {"terrain_ids": [1]},
    ("PUT", "/terrains/{terrain_id}/limites"): {"contour": [[0, 0], [1, 0], [1, 1]]},
    ("PUT", "/terrains/{terrain_id}/climat"): {
        "zone": "Océanique", "code_koppen": "Cfb", "rusticite_usda": "8b",
        "temperature_moyenne_c": 12, "precipitations_mm": 700, "jours_de_gel": 30,
    },
    ("PUT", "/terrains/{terrain_id}/precipitations"): {
        "moyennes": [60] * 12, "decennales": [100] * 12, "centennales": [160] * 12,
    },
    ("PUT", "/terrains/{terrain_id}/pedologie"): {
        "unite_typologique": "Luvisol", "texture": "limon", "ph": 7, "profondeur_cm": 80,
        "reserve_utile_mm": 120, "drainage": "bon", "matiere_organique_pct": 2,
    },
}


@pytest.mark.parametrize("methode,chemin", [r for r in ROUTES if r[1] not in SANS_COMPTE])
def test_connexion_obligatoire_partout(methode, chemin):
    url = re.sub(r"\{\w+\}", "1", chemin)
    assert TestClient(app).request(methode, url, json={}).status_code == 401


def test_chaque_ressource_privee_refuse_un_intrus(api, fabrique):
    with fabrique() as s:
        demo = s.scalars(select(User).where(User.email == "demo@permacopia.fr")).one()
        s.add(Commentaire(scenario_id=1, texte="c", auteur_id=demo.id))
        s.commit()

        def premier(modele, *criteres):
            return s.scalars(select(modele.id).where(*criteres)).first()

        s.add(Perspective(scenario_id=1, nom="P", element_ids=[]))
        s.commit()
        ids = {
            "terrain_id": 1,
            "scenario_id": 1,
            "element_id": premier(Element, Element.scenario_id == 1),
            "flux_id": premier(Flux),
            "annotation_id": premier(Annotation),
            "perspective_id": premier(Perspective),
            "signalement_id": premier(Signalement),
            "commentaire_id": premier(Commentaire),
            # Sous-ressources : la garde du parent s'applique avant leur recherche.
            "version_id": 1, "jeton_id": 1, "user_id": 1, "terrain_integre_id": 1,
        }
        element_terrain = premier(Element, Element.terrain_id == 1)
        # Suppressions à annuler : un élément du scénario, un du terrain.
        s.add(ElementSupprime(element_id=9001, scenario_id=1, contenu={}))
        s.add(ElementSupprime(element_id=9002, terrain_id=1, contenu={}))
        s.commit()
    assert None not in ids.values() and element_terrain is not None

    intrus = _inscrire(api)
    ouvertes = []
    for methode, chemin in ROUTES:
        if "{" not in chemin:
            continue
        variantes = [ids]
        if "{element_id}" in chemin:
            variantes.append({**ids, "element_id": element_terrain})
        if chemin == "/elements/{element_id}/restore":
            variantes = [{"element_id": 9001}, {"element_id": 9002}]
        for v in variantes:
            r = api.request(
                methode, chemin.format(**v), json=CORPS.get((methode, chemin), {}), headers=intrus
            )
            if (methode, chemin) == ("GET", "/terrains/{terrain_id}/scenarios"):
                assert r.json() == []  # liste filtrée plutôt que refusée
            elif r.status_code != 403:
                ouvertes.append((methode, chemin, r.status_code))
    assert ouvertes == []


def test_lecture_d_element_suit_le_scenario(api):
    demo, lecteur = _demo(api), _inscrire(api, "lecteur@x.y")
    detail = api.get("/scenarios/1", headers=demo).json()
    eid = next(e["id"] for e in detail["elements"] if e["derniere_capture"])
    chemins = [f"/elements/{eid}/{c}" for c in ("captures-terrain", "ecart", "rendement")]
    assert [api.get(c, headers=demo).status_code for c in chemins] == [200] * 3
    assert [api.get(c, headers=lecteur).status_code for c in chemins] == [403] * 3
    api.put("/scenarios/1/visibilite", json={"visibilite": "public"}, headers=demo)
    assert [api.get(c, headers=lecteur).status_code for c in chemins] == [200] * 3
    assert api.get("/elements/99999/ecart", headers=demo).status_code == 404


# --- Connexion ------------------------------------------------------------------


def test_changer_de_mot_de_passe_revoque_les_jetons(api):
    vole = _inscrire(api, "u@x.y")
    r = api.put(
        "/auth/me/mot-de-passe", json={"ancien": "motdepasse", "nouveau": "nouveaumdp1"}, headers=vole
    )
    assert r.status_code == 200
    assert api.get("/auth/me", headers=vole).status_code == 401
    courant = {"Authorization": f"Bearer {r.json()['token']}"}
    assert api.get("/auth/me", headers=courant).status_code == 200
    assert _connecter(api, "u@x.y", "nouveaumdp1").status_code == 200


def test_jeton_anterieur_a_la_version_reste_valable():
    import jwt

    from app.config import JWT_ALGO, SECRET_KEY

    ancien = jwt.encode({"sub": "7"}, SECRET_KEY, algorithm=JWT_ALGO)
    assert securite.decoder_token(ancien) == (7, 0)


def test_mot_de_passe_trop_court_refuse(api):
    corps = {"email": "c@x.y", "mot_de_passe": "123456789", "nom": "C"}
    assert api.post("/auth/register", json=corps).status_code == 422
    # Un compte existant au mot de passe plus court (demo1234) se connecte toujours.
    assert _connecter(api, "demo@permacopia.fr", "demo1234").status_code == 200


def test_force_brute_limitee(api, monkeypatch):
    # bcrypt neutralisé : seul le comptage est testé ici.
    monkeypatch.setattr(securite, "verifier", lambda mdp, _: mdp == "demo1234")
    for _ in range(CONNEXION_MAX_PAR_COMPTE):
        assert _connecter(api, "demo@permacopia.fr", "faux").status_code == 401
    # Même le bon mot de passe est refusé, et la casse de l'email ne contourne rien.
    r = _connecter(api, "DEMO@permacopia.fr", "demo1234")
    assert r.status_code == 429 and 0 < int(r.headers["retry-after"]) <= CONNEXION_FENETRE_S
    # Un autre compte n'est pas touché.
    assert _connecter(api, "collab@permacopia.fr", "demo1234").status_code == 200


def test_limiteur_fenetre_et_adresse():
    t = [0.0]
    limiteur = LimiteurConnexion(horloge=lambda: t[0])
    for i in range(CONNEXION_MAX_PAR_ADRESSE):
        limiteur.tenter("1.2.3.4", f"u{i}@x.y")
    with pytest.raises(TropDeTentatives):
        limiteur.tenter("1.2.3.4", "autre@x.y")
    limiteur.tenter("5.6.7.8", "autre@x.y")  # autre adresse : libre
    t[0] = CONNEXION_FENETRE_S + 1
    limiteur.tenter("1.2.3.4", "autre@x.y")  # fenêtre écoulée


def test_limiteur_ne_compte_pas_les_reussites():
    limiteur = LimiteurConnexion(horloge=lambda: 0.0)
    for _ in range(CONNEXION_MAX_PAR_ADRESSE * 2):
        limiteur.tenter("1.2.3.4", "u@x.y")
        limiteur.reussir("1.2.3.4", "u@x.y")


def test_compte_inexistant_verifie_aussi_une_empreinte(api, monkeypatch):
    # Même travail bcrypt que le compte existe ou non : le temps ne révèle rien.
    appels = []
    monkeypatch.setattr(securite, "verifier", lambda mdp, empreinte: appels.append(empreinte))
    _connecter(api, "demo@permacopia.fr", "faux")
    _connecter(api, "inconnu@x.y", "faux")
    assert len(appels) == 2


# --- Données ----------------------------------------------------------------------


def test_pas_de_compte_demo_en_production(fabrique):
    with fabrique() as s:
        seed_initial(s, "production")
        assert s.scalars(select(User)).all() == []
        assert s.scalars(select(TypeCatalogue)).first() is not None  # catalogue présent
        seed_initial(s, "dev")
        assert len(s.scalars(select(User)).all()) == 2


def test_couleur_limitee_au_format_hexadecimal(api):
    demo = _demo(api)
    api.post("/scenarios/1/verrou/acquerir", headers=demo)
    eid = next(
        e["id"] for e in api.get("/scenarios/1", headers=demo).json()["elements"] if e["scenario_id"]
    )

    def colorer(**champs):
        return api.put(f"/elements/{eid}", json=champs, headers=demo)

    injection = '"><img src=x onerror=alert(1)>'
    assert colorer(couleur=injection).status_code == 422
    assert colorer(couleur_secondaire=injection).status_code == 422
    assert colorer(couleur="#ff0000\n").status_code == 422
    assert colorer(couleur="#A1b2C3").json()["couleur"] == "#A1b2C3"
    assert colorer(couleur="").json()["couleur"] is None
    assert colorer(couleur=None).status_code == 200
