"""Commentaires des lecteurs aux designers : signés, hors conception, posés
sans le stylo (à la différence des annotations, éléments de design)."""

from app.models import Scenario, Terrain, User
from app.schemas.commentaire import CommentaireCreate
from app.schemas.element import ElementCreate
from app.schemas.geometrie import GeometriePoint
from app.services import commentaires as service
from app.services import elements as elements_service
from app.services import scenarios as scenarios_service
from app.services import versions

from test_habilitation import _auth, _token, api  # noqa: F401  (fixture)


def _contexte(session):
    u = User(email="lect@x.y", nom="Lectrice", mot_de_passe_hash="x")
    terrain = Terrain(nom="T", ancrage_lat=47.0, ancrage_lon=-0.8)
    session.add_all([u, terrain])
    session.flush()
    scenario = Scenario(terrain_id=terrain.id, nom="S")
    session.add(scenario)
    session.flush()
    element = elements_service.creer_element(
        session,
        scenario.id,
        ElementCreate(
            type_catalogue="guilde",
            primitive_geometrique="point",
            geometrie=GeometriePoint(type="point", x=1, y=1),
        ),
    )
    return u, scenario, element


def test_commentaire_signe_et_hors_conception(session):
    u, scenario, element = _contexte(session)
    v = versions.creer_version(session, scenario, "V")
    c = service.creer(
        session, scenario.id, CommentaireCreate(element_id=element.id, texte=" Trop ombragé ? "), u.id
    )
    session.refresh(c)
    assert (c.texte, c.auteur_nom, c.traite) == ("Trop ombragé ?", "Lectrice", False)
    assert c.cree_le is not None
    # Ni changement de conception, ni contenu de version, ni copie à la dérivation.
    assert versions.etat_identique(session, scenario, v)
    assert "commentaires" not in versions.creer_version(session, scenario, "V2").contenu
    copie = scenarios_service.dupliquer_scenario(session, scenario.id, "Variante")
    assert service.lister(session, copie.id, u.id) == []


def test_commentaire_api_droits(api):  # noqa: F811
    prop = _token(api, "own3@x.y", "Designer")
    t = api.post("/terrains", json={"nom": "T", "ancrage_lat": 47.0, "ancrage_lon": -0.8}, headers=_auth(prop)).json()
    sid = api.post(f"/terrains/{t['id']}/scenarios", json={"nom": "S"}, headers=_auth(prop)).json()["id"]
    assert api.put(f"/scenarios/{sid}/visibilite", json={"visibilite": "public"}, headers=_auth(prop)).status_code == 200

    # Un lecteur commente sans le stylo ; signé, date en UTC.
    lecteur = _token(api, "lect2@x.y", "Lectrice")
    r = api.post(f"/scenarios/{sid}/commentaires", json={"texte": "Pensez au compost"}, headers=_auth(lecteur))
    assert r.status_code == 201, r.text
    c = r.json()
    assert c["auteur_nom"] == "Lectrice" and c["element_id"] is None
    assert c["cree_le"].endswith(("Z", "+00:00"))
    assert api.post(f"/scenarios/{sid}/commentaires", json={"texte": ""}, headers=_auth(lecteur)).status_code == 422

    # Seuls les designers marquent traité ; un autre lecteur ne supprime pas.
    autre = _token(api, "autre3@x.y", "Autre")
    assert api.put(f"/commentaires/{c['id']}", json={"traite": True}, headers=_auth(lecteur)).status_code == 403
    assert api.delete(f"/commentaires/{c['id']}", headers=_auth(autre)).status_code == 403
    r = api.put(f"/commentaires/{c['id']}", json={"traite": True}, headers=_auth(prop))
    assert r.status_code == 200 and r.json()["traite"] is True
    liste = api.get(f"/scenarios/{sid}/commentaires", headers=_auth(autre)).json()
    assert [x["texte"] for x in liste] == ["Pensez au compost"]

    # L'auteur supprime le sien ; un tiers sans accès ne commente pas.
    assert api.delete(f"/commentaires/{c['id']}", headers=_auth(lecteur)).status_code == 204
    assert api.put(f"/scenarios/{sid}/visibilite", json={"visibilite": "prive"}, headers=_auth(prop)).status_code == 200
    assert api.post(f"/scenarios/{sid}/commentaires", json={"texte": "x"}, headers=_auth(autre)).status_code == 403


def test_lecture_par_utilisateur(api):  # noqa: F811
    """Non lu pour les autres jusqu'à lecture ; lu d'office pour son auteur."""
    prop = _token(api, "own4@x.y", "Designer")
    t = api.post("/terrains", json={"nom": "T", "ancrage_lat": 47.0, "ancrage_lon": -0.8}, headers=_auth(prop)).json()
    sid = api.post(f"/terrains/{t['id']}/scenarios", json={"nom": "S"}, headers=_auth(prop)).json()["id"]
    assert api.put(f"/scenarios/{sid}/visibilite", json={"visibilite": "public"}, headers=_auth(prop)).status_code == 200
    lecteur = _token(api, "lect4@x.y", "Lectrice")
    c = api.post(f"/scenarios/{sid}/commentaires", json={"texte": "?"}, headers=_auth(lecteur)).json()
    assert c["lu"] is True

    def lu_par(tok):
        return [x["lu"] for x in api.get(f"/scenarios/{sid}/commentaires", headers=_auth(tok)).json()]

    assert lu_par(prop) == [False] and lu_par(lecteur) == [True]
    r = api.post(f"/scenarios/{sid}/commentaires/lus", json={"ids": [c["id"], 999]}, headers=_auth(prop))
    assert r.status_code == 204
    assert lu_par(prop) == [True]
    # Idempotent.
    assert api.post(f"/scenarios/{sid}/commentaires/lus", json={"ids": [c["id"]]}, headers=_auth(prop)).status_code == 204
    # Supprimer le commentaire efface ses lectures.
    assert api.delete(f"/commentaires/{c['id']}", headers=_auth(prop)).status_code == 204


def test_reponses_en_fil(session):
    """Répondre : un seul niveau (comme les discussions des réseaux sociaux) ;
    la réponse vise l'élément du fil ; supprimer l'origine supprime le fil."""
    u, scenario, element = _contexte(session)
    racine = service.creer(session, scenario.id, CommentaireCreate(element_id=element.id, texte="Q ?"), u.id)
    r1 = service.creer(session, scenario.id, CommentaireCreate(texte="R1", parent_id=racine.id), u.id)
    r2 = service.creer(session, scenario.id, CommentaireCreate(texte="R2", parent_id=r1.id), u.id)
    assert (r1.parent_id, r2.parent_id) == (racine.id, racine.id)
    assert (r1.element_id, r2.element_id) == (element.id, element.id)
    service.supprimer(session, racine.id)
    assert service.lister(session, scenario.id, u.id) == []


def test_reponse_a_un_commentaire_d_un_autre_scenario_refusee(session):
    u, scenario, element = _contexte(session)
    autre = Scenario(terrain_id=scenario.terrain_id, nom="Autre")
    session.add(autre)
    session.flush()
    racine = service.creer(session, autre.id, CommentaireCreate(texte="Q ?"), u.id)
    import pytest

    from app.services.erreurs import IntrouvableError

    with pytest.raises(IntrouvableError):
        service.creer(session, scenario.id, CommentaireCreate(texte="R", parent_id=racine.id), u.id)
