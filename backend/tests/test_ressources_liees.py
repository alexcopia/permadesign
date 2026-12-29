"""Ressources liées par l'ERP (spec 10.5) : résumé en cache, détail à la
demande, mode dégradé quand l'ERP est injoignable."""

from test_mnt import _designer, api  # noqa: F401 (fixture)
from test_versions import POS, _element


def _scenario_livre(api, h):  # noqa: F811
    t = api.post("/terrains", json={"nom": "Projet", **POS}, headers=h).json()
    sc = api.post(f"/terrains/{t['id']}/scenarios", json={"nom": "S"}, headers=h).json()
    e = _element(api, h, sc["id"], 1)
    refs = api.post(f"/scenarios/{sc['id']}/livraisons", json={"habitat_id": "simulation-1"}, headers=h).json()
    return sc, e, refs["references_attribuees"][str(e["id"])]


def test_resume_en_cache_et_detail(api, monkeypatch):  # noqa: F811
    h = _designer(api, "p@x.y")
    sc, _, ref = _scenario_livre(api, h)
    url = f"/scenarios/{sc['id']}/ressources-liees"
    r = api.get(url, headers=h).json()
    assert r["disponible"] and ref in r["par_reference"]
    ressources = r["par_reference"][ref]
    # element_libre → objet « generic » : 0 ou 1 plan selon le numéro.
    assert all(x["lien"].startswith("https://") for x in ressources)

    # ERP injoignable : le cache reste servi, marqué indisponible.
    monkeypatch.setenv("PERMADESIGN_ERP", "indisponible")
    r2 = api.get(url, params={"rafraichir": True}, headers=h).json()
    assert not r2["disponible"] and r2["par_reference"][ref] == ressources


def test_detail_a_la_demande(api):  # noqa: F811
    h = _designer(api, "p@x.y")
    t = api.post("/terrains", json={"nom": "Projet", **POS}, headers=h).json()
    sc = api.post(f"/terrains/{t['id']}/scenarios", json={"nom": "S"}, headers=h).json()
    # Guilde implantée importée de PermaGuild : référence déjà connue de l'ERP.
    api.post(f"/scenarios/{sc['id']}/elements/import-permaguild", headers=h)
    r = api.get(f"/scenarios/{sc['id']}/ressources-liees", headers=h).json()
    ressources = next(v for k, v in r["par_reference"].items() if k.startswith("guild_implantation:"))
    assert [x["nature"] for x in ressources] == ["implantation", "entretien", "modele"]
    assert ressources[0]["application"] == "PermaGuild"
    d = api.get(
        f"/scenarios/{sc['id']}/ressources-liees/detail",
        params={"ressource_id": ressources[0]["ressource_id"]},
        headers=h,
    )
    assert d.status_code == 200 and d.json()["details"]
    # Une ressource étrangère au scénario n'est pas servie.
    autre = api.get(
        f"/scenarios/{sc['id']}/ressources-liees/detail", params={"ressource_id": "work:9/plans"}, headers=h
    )
    assert autre.status_code == 404


def test_cache_frais_non_redemande(api, monkeypatch):  # noqa: F811
    h = _designer(api, "p@x.y")
    sc, _, ref = _scenario_livre(api, h)
    url = f"/scenarios/{sc['id']}/ressources-liees"
    premiere = api.get(url, headers=h).json()["synchronise_le"]
    # Cache frais : l'ERP n'est pas rappelé (sinon il serait « indisponible »).
    monkeypatch.setenv("PERMADESIGN_ERP", "indisponible")
    r = api.get(url, headers=h).json()
    assert r["disponible"] and r["synchronise_le"] == premiere
