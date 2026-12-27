"""ERP réel (transport simulé, aucun appel réseau) : guildes proposées, implantations
envoyées à la livraison, compte relié."""

import json

import httpx
import pytest
from test_mnt import _auth, api  # noqa: F401 (fixture)
from test_versions import POS

from app import dependencies
from app.adapters.erp_http import ClientErp

ETAPE = {"id": "12", "libelle": "Verger · Création · Esquisse"}


class Erp:
    """Jeton exigé ; attribue « guild_implantation:<n> » à ce qui n'a pas de référence."""

    def __init__(self):
        self.jeton, self.recus, self.connexions, self.refus, self.panne = "j1", [], 0, None, False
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
        if r.url.path == "/api/v0/design/steps/":
            return httpx.Response(200, json=[ETAPE])
        assert (r.method, r.url.path) == ("POST", "/api/v0/design/deliveries/")
        if self.refus:
            return httpx.Response(400, json={"detail": self.refus})
        recu = json.loads(r.content)
        self.recus.append(recu)
        return httpx.Response(201, json={
            "livrable_id": f"design:{len(self.recus)}", "etape_id": ETAPE["id"], "etape_libelle": "Esquisse",
            "indice": "A",
            "references": {str(i["element_id"]): f"guild_implantation:{500 + i['element_id']}"
                           for i in recu["implantations"] if not i["reference"]},
        })


@pytest.fixture
def erp(monkeypatch):
    serveur = Erp()
    client = ClientErp("http://erp.test/", "designer", "x", transport=httpx.MockTransport(serveur))
    ports = (dependencies.get_referentiel_guildes_port, dependencies.get_livraison_erp_port,
             dependencies.get_ressources_erp_port)
    monkeypatch.setenv("PERMADESIGN_ERP_URL", "http://erp.test/")
    monkeypatch.setenv("PERMADESIGN_ERP_UTILISATEUR", "P@x.y")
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
    r = api.post(f"/scenarios/{sid}/livraisons", json={"etape_id": "12", **data}, headers=h)
    assert r.status_code == code, r.text
    return r.json()


CERCLE = {"type": "cercle", "centre_x": 10, "centre_y": 0, "rayon": 5}


def test_guildes_de_l_erp(api, erp):  # noqa: F811
    lues = api.get("/referentiel/guildes?zone=2", headers=_auth(api, "p@x.y")).json()
    assert [(g["id"], g["name"], g["categorie"]) for g in lues] == [
        ("guild:2", "abri", ""), ("guild:9", "Buttes", "nourriciere"), ("guild:4", "Verger", "nourriciere")]
    # Les guildes privées du designer ne sont montrées qu'à lui.
    autres = api.get("/referentiel/guildes", headers=_auth(api, "q@x.y")).json()
    assert [g["id"] for g in autres] == ["guild:2", "guild:4"]


def test_les_guildes_dessinees_partent_comme_implantations(api, erp):  # noqa: F811
    h = _auth(api, "p@x.y")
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


def test_seul_le_compte_relie_livre(api, erp, monkeypatch):  # noqa: F811
    h = _auth(api, "q@x.y")
    _, sc = _scenario(api, h)
    assert api.get(f"/scenarios/{sc['id']}/livraisons/etapes", headers=h).status_code == 403
    _livrer(api, h, sc["id"], code=403)
    # Personne tant que le compte relié n'est pas désigné.
    monkeypatch.delenv("PERMADESIGN_ERP_UTILISATEUR")
    p = _auth(api, "p@x.y")
    _, sc = _scenario(api, p)
    _livrer(api, p, sc["id"], code=403)
    assert erp.recus == []


def test_refus_panne_et_jeton_expire(api, erp):  # noqa: F811
    h = _auth(api, "p@x.y")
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
    r = api.get(f"/scenarios/{sc['id']}/livraisons/etapes", headers=h)
    assert r.status_code == 502 and "injoignable" in r.json()["detail"]
