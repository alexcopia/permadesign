"""Livraison de versions à l'ERP (spec 10.3) : livrer = publier une version ;
étapes fournies par l'ERP ; références attribuées hors conception."""

from test_mnt import _auth, api  # noqa: F401 (fixture)
from test_versions import POS, _element


def _scenario(api, h):  # noqa: F811
    t = api.post("/terrains", json={"nom": "Projet", **POS}, headers=h).json()
    return api.post(f"/terrains/{t['id']}/scenarios", json={"nom": "S"}, headers=h).json()


def _livrer(api, h, sid, **data):  # noqa: F811
    r = api.post(f"/scenarios/{sid}/livraisons", json={"etape_id": "APS", **data}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def test_etapes_fournies_par_l_erp(api):  # noqa: F811
    h = _auth(api, "p@x.y")
    sc = _scenario(api, h)
    etapes = api.get(f"/scenarios/{sc['id']}/livraisons/etapes", headers=h).json()
    assert {"id": "APS", "libelle": "Avant-projet sommaire"} in etapes
    r = api.post(f"/scenarios/{sc['id']}/livraisons", json={"etape_id": "INCONNUE"}, headers=h)
    assert r.status_code == 422


def test_livrer_l_etat_actuel(api):  # noqa: F811
    h = _auth(api, "p@x.y")
    sc = _scenario(api, h)
    e1 = _element(api, h, sc["id"], 1)

    r = _livrer(api, h, sc["id"])
    assert r["version_creee"] and r["version"]["origine"] == "livraison"
    assert r["livraison"]["etape_libelle"] == "Avant-projet sommaire" and r["livraison"]["indice"] == "A"
    assert list(r["references_attribuees"]) == [str(e1["id"])]
    # La référence attribuée ne « change » pas la conception : relivrer
    # l'état actuel réutilise la version, avec un nouvel indice.
    r2 = _livrer(api, h, sc["id"])
    assert not r2["version_creee"] and r2["version"]["id"] == r["version"]["id"]
    assert r2["livraison"]["indice"] == "B" and r2["references_attribuees"] == {}
    versions = api.get(f"/scenarios/{sc['id']}/versions", headers=h).json()
    assert [l["indice"] for l in versions[0]["livraisons"]] == ["A", "B"]


def test_livrer_une_version_existante_et_une_variante(api):  # noqa: F811
    h = _auth(api, "p@x.y")
    sc = _scenario(api, h)
    _element(api, h, sc["id"], 1)
    v = api.post(f"/scenarios/{sc['id']}/versions", json={"nom": "Jalon"}, headers=h).json()
    _element(api, h, sc["id"], 5)  # l'état évolue après la version
    r = _livrer(api, h, sc["id"], version_id=v["id"], etape_id="ESQ")
    assert not r["version_creee"] and r["version"]["id"] == v["id"]
    # Tout scénario peut être livré, pas seulement le scénario de référence.
    variante = api.post(f"/scenarios/{sc['id']}/dupliquer", json={"nom": "V"}, headers=h).json()
    assert not variante["est_reference"]
    assert _livrer(api, h, variante["id"])["livraison"]["etape_id"] == "APS"


def test_livraison_reservee_aux_editeurs(api):  # noqa: F811
    h = _auth(api, "p@x.y")
    sc = _scenario(api, h)
    lecteur = _auth(api, "l@x.y")
    api.post(f"/scenarios/{sc['id']}/partages", json={"email": "l@x.y", "role": "viewer"}, headers=h)
    r = api.post(f"/scenarios/{sc['id']}/livraisons", json={"etape_id": "APS"}, headers=lecteur)
    assert r.status_code == 403
