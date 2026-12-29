"""ERP réel (transport simulé, aucun appel réseau) : guildes proposées, implantations
envoyées à la livraison, designer nommé à l'ERP."""

import json

import httpx
import pytest
from test_mnt import _auth, _designer, api  # noqa: F401 (fixture)
from test_versions import POS

from app import dependencies
from app.adapters.erp_http import ClientErp

HABITAT = {"id": "12", "libelle": "Grande Fontaine · 1 rue du Verger"}


class Erp:
    """Jeton exigé ; attribue « guild_implantation:<n> » à ce qui n'a pas de référence."""

    def __init__(self):
        self.jeton, self.recus, self.connexions, self.refus, self.panne = "j1", [], 0, None, False
        self.designers = []
        self.guildes = [
            {"id": n, "name": nom, "shortname": nom[:3], "description": None, "guild_type": genre, "public": public}
            for n, nom, genre, public in (
                (4, "Verger", "PERMA", True), (9, "Buttes", "vegetable", False), (2, "abri", "SUPPORT", True))
        ]

    def __call__(self, r):
        if self.panne:
            raise httpx.ConnectError("éteint")
        if r.url.path == "/api/v0/auth/token/":
            self.connexions += 1
            return httpx.Response(200, json={"access": self.jeton})
        if r.headers.get("Authorization") != f"Bearer {self.jeton}":
            return httpx.Response(401)
        if r.url.path == "/api/v0/guilds/":
            vues = [g for g in self.guildes if g["public"] or r.url.params.get("scope") != "public"]
            n = int(r.url.params["page"])
            return httpx.Response(200, json={"results": vues[n - 1 : n], "next": "suite" if n < len(vues) else None})
        if r.url.path == "/api/v0/design/habitats/":
            self.designers.append(r.headers["X-Designer"])
            return httpx.Response(200, json=[HABITAT] if r.headers["X-Designer"] != "sans@x.y" else [])
        assert (r.method, r.url.path) == ("POST", "/api/v0/design/deliveries/")
        if self.refus:
            return httpx.Response(400, json={"detail": self.refus})
        self.designers.append(r.headers["X-Designer"])
        recu = json.loads(r.content)
        self.recus.append(recu)
        return httpx.Response(201, json={
            "livrable_id": f"design:{len(self.recus)}", "habitat_id": HABITAT["id"],
            "habitat_libelle": "Grande Fontaine",
            "indice": "A",
            "references": {str(i["element_id"]): f"guild_implantation:{500 + i['element_id']}"
                           for i in recu["implantations"] if not i["reference"]},
        })


@pytest.fixture
def erp(monkeypatch):
    serveur = Erp()
    client = ClientErp("http://erp.test/", "p@x.y", "x", transport=httpx.MockTransport(serveur))
    ports = (dependencies.get_referentiel_guildes_port, dependencies.get_livraison_erp_port,
             dependencies.get_ressources_erp_port)
    monkeypatch.setenv("PERMADESIGN_ERP_URL", "http://erp.test/")
    monkeypatch.setenv("PERMADESIGN_ERP_COMPTE", "P@x.y")
    monkeypatch.setattr(dependencies, "_client_erp", lambda: client)
    for port in ports:
        port.cache_clear()
    yield serveur
    for port in ports:
        port.cache_clear()


def _scenario(api, h):  # noqa: F811
    t = api.post("/terrains", json={"nom": "Projet", **POS}, headers=h).json()
    return t, api.post(f"/terrains/{t['id']}/scenarios", json={"nom": "S"}, headers=h).json()


def _guilde(api, h, sid, geometrie, modele="guild:4"):  # noqa: F811
    api.post(f"/scenarios/{sid}/verrou/acquerir", headers=h)
    r = api.post(f"/scenarios/{sid}/elements", headers=h, json={
        "type_catalogue": "guilde", "primitive_geometrique": geometrie["type"], "geometrie": geometrie,
        "attributs": {"guilde_modele": modele} if modele else {}})
    assert r.status_code == 201, r.text
    return r.json()


def _livrer(api, h, sid, code=201, **data):  # noqa: F811
    r = api.post(f"/scenarios/{sid}/livraisons", json={"habitat_id": "12", **data}, headers=h)
    assert r.status_code == code, r.text
    return r.json()


CERCLE = {"type": "cercle", "centre_x": 10, "centre_y": 0, "rayon": 5}


def test_guildes_de_l_erp(api, erp):  # noqa: F811
    lues = api.get("/referentiel/guildes?zone=2", headers=_designer(api, "p@x.y")).json()
    assert [(g["id"], g["name"], g["categorie"]) for g in lues] == [
        ("guild:2", "abri", ""), ("guild:9", "Buttes", "nourriciere"), ("guild:4", "Verger", "nourriciere")]
    # Les guildes privées du designer ne sont montrées qu'à lui.
    autres = api.get("/referentiel/guildes", headers=_designer(api, "q@x.y")).json()
    assert [g["id"] for g in autres] == ["guild:2", "guild:4"]


def test_les_guildes_dessinees_partent_comme_implantations(api, erp):  # noqa: F811
    h = _designer(api, "p@x.y")
    terrain, sc = _scenario(api, h)
    cercle = _guilde(api, h, sc["id"], CERCLE)
    point = _guilde(api, h, sc["id"], {"type": "point", "x": 0, "y": 0})
    # Choisie dans le référentiel fictif, puis sans guilde choisie : rien à implanter.
    _guilde(api, h, sc["id"], {"type": "point", "x": 1, "y": 0}, modele=4)
    _guilde(api, h, sc["id"], {"type": "point", "x": 2, "y": 0}, modele=None)

    r = _livrer(api, h, sc["id"])
    envoyees = {i["element_id"]: i for i in erp.recus[0]["implantations"]}
    assert set(envoyees) == {cercle["id"], point["id"]}
    assert r["guildes_sans_modele"] == 2
    assert r["references_attribuees"][str(point["id"])] == f"guild_implantation:{500 + point['id']}"
    p, c = envoyees[point["id"]], envoyees[cercle["id"]]
    assert (p["lat"], p["lng"]) == pytest.approx((terrain["ancrage_lat"], terrain["ancrage_lon"]))
    assert p["surface"] is None
    assert c["guilde"] == "guild:4" and c["reference"] is None
    # À l'est de l'ancrage, contour fermé et en [longitude, latitude] (GeoJSON).
    assert c["lng"] > p["lng"] and c["lat"] == pytest.approx(p["lat"])
    contour = c["surface"]["coordinates"][0]
    assert contour[0] == contour[-1] and min(x for x, _ in contour) < c["lng"] < max(x for x, _ in contour)
    assert all(abs(y - c["lat"]) < 1e-4 for _, y in contour)

    # Déjà implantées : leur référence accompagne aussi une version d'avant la livraison.
    r2 = _livrer(api, h, sc["id"], version_id=r["version"]["id"])
    attribuees = set(r["references_attribuees"].values())
    assert r2["references_attribuees"] == {}
    assert {i["reference"] for i in erp.recus[1]["implantations"]} == attribuees
    assert {e["reference_externe"] for e in erp.recus[1]["modele"]["elements"]} >= attribuees


def test_l_adresse_seule_ne_montre_pas_les_guildes_privees(api, erp):  # noqa: F811
    """L'inscription est ouverte : prendre l'adresse du compte relié ne donne rien."""
    lues = api.get("/referentiel/guildes", headers=_auth(api, "p@x.y")).json()
    assert "guild:9" not in [g["id"] for g in lues]


def test_l_export_est_fait_au_nom_du_designer(api, erp):  # noqa: F811
    h = _designer(api, "q@x.y")
    _, sc = _scenario(api, h)
    assert api.get("/livraisons/habitats", headers=h).json() == [HABITAT]
    image = "data:image/png;base64,AAAA"
    _livrer(api, h, sc["id"], image=image)
    assert set(erp.designers) == {"q@x.y"}
    recu = erp.recus[0]
    assert (recu["habitat_id"], recu["image"]) == ("12", image)
    assert recu["lien"].startswith(f"/scenarios/{sc['id']}/versions/")
    _livrer(api, h, sc["id"], code=422, image="https://exemple.fr/a.png")
    # Sans droit dans PermaDesign, ou sans habitat dans l'ERP.
    simple = _auth(api, "r@x.y")
    _, sien = _scenario(api, simple)
    assert api.get("/livraisons/habitats", headers=simple).status_code == 403
    _livrer(api, simple, sien["id"], code=403)
    sans = _designer(api, "sans@x.y")
    _, sien = _scenario(api, sans)
    assert api.get("/livraisons/habitats", headers=sans).json() == []
    _livrer(api, sans, sien["id"], code=422)
    assert len(erp.recus) == 1


def test_refus_panne_et_jeton_expire(api, erp):  # noqa: F811
    h = _designer(api, "p@x.y")
    _, sc = _scenario(api, h)
    _guilde(api, h, sc["id"], CERCLE)
    erp.refus = "Ces guildes sont inconnues. Rien n'a été livré."
    assert _livrer(api, h, sc["id"], code=422)["detail"] == erp.refus
    erp.refus, erp.jeton = None, "j2"
    # La version prise d'office au premier essai est reprise, pas doublée.
    assert _livrer(api, h, sc["id"])["version_creee"] is False
    assert erp.connexions == 2
    # Pas de ressources fictives sur de vrais objets.
    liees = api.get(f"/scenarios/{sc['id']}/ressources-liees", headers=h).json()["par_reference"]
    assert not any(liees.values())
    erp.panne = True
    r = api.get("/livraisons/habitats", headers=h)
    assert r.status_code == 502 and "injoignable" in r.json()["detail"]
