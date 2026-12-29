"""Livraison de versions à l'ERP (spec 10.3) : livrer = publier une version ;
habitats fournis par l'ERP ; droit de designer ; lien de lecture ; références attribuées hors conception."""

from test_mnt import _auth, _designer, api  # noqa: F401 (fixture)
from test_versions import POS, _element


def _scenario(api, h):  # noqa: F811
    t = api.post("/terrains", json={"nom": "Projet", **POS}, headers=h).json()
    return api.post(f"/terrains/{t['id']}/scenarios", json={"nom": "S"}, headers=h).json()


def _livrer(api, h, sid, **data):  # noqa: F811
    r = api.post(f"/scenarios/{sid}/livraisons", json={"habitat_id": "simulation-1", **data}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def test_habitats_fournis_par_l_erp(api):  # noqa: F811
    h = _designer(api, "p@x.y")
    sc = _scenario(api, h)
    habitats = api.get("/livraisons/habitats", headers=h).json()
    # L'export simulé se reconnaît à l'écran.
    assert [x["id"] for x in habitats] == ["simulation-1", "simulation-2"]
    assert all("Simulation" in x["libelle"] for x in habitats)
    r = api.post(f"/scenarios/{sc['id']}/livraisons", json={"habitat_id": "3"}, headers=h)
    assert r.status_code == 422


def test_export_reserve_aux_designers(api):  # noqa: F811
    h = _auth(api, "p@x.y")
    sc = _scenario(api, h)
    assert api.get("/auth/me", headers=h).json()["est_designer"] is False
    # Le compte ne peut pas se donner ce droit.
    api.put("/auth/me", json={"est_designer": True, "parametres": {"est_designer": True}}, headers=h)
    assert api.get("/auth/me", headers=h).json()["est_designer"] is False
    assert api.get("/livraisons/habitats", headers=h).status_code == 403
    r = api.post(f"/scenarios/{sc['id']}/livraisons", json={"habitat_id": "simulation-1"}, headers=h)
    assert r.status_code == 403
    assert api.get(f"/scenarios/{sc['id']}/versions", headers=h).json() == []


def test_livrer_l_etat_actuel(api):  # noqa: F811
    h = _designer(api, "p@x.y")
    sc = _scenario(api, h)
    e1 = _element(api, h, sc["id"], 1)

    r = _livrer(api, h, sc["id"])
    assert r["version_creee"] and r["version"]["origine"] == "livraison"
    assert "Restanques" in r["livraison"]["habitat_libelle"] and r["livraison"]["indice"] == "A"
    assert list(r["references_attribuees"]) == [str(e1["id"])]
    # La référence attribuée ne « change » pas la conception : relivrer
    # l'état actuel réutilise la version, avec un nouvel indice.
    r2 = _livrer(api, h, sc["id"])
    assert not r2["version_creee"] and r2["version"]["id"] == r["version"]["id"]
    assert r2["livraison"]["indice"] == "B" and r2["references_attribuees"] == {}
    versions = api.get(f"/scenarios/{sc['id']}/versions", headers=h).json()
    assert [l["indice"] for l in versions[0]["livraisons"]] == ["A", "B"]


def test_livrer_une_version_existante_et_une_variante(api):  # noqa: F811
    h = _designer(api, "p@x.y")
    sc = _scenario(api, h)
    _element(api, h, sc["id"], 1)
    v = api.post(f"/scenarios/{sc['id']}/versions", json={"nom": "Jalon"}, headers=h).json()
    _element(api, h, sc["id"], 5)  # l'état évolue après la version
    r = _livrer(api, h, sc["id"], version_id=v["id"], habitat_id="simulation-2")
    assert not r["version_creee"] and r["version"]["id"] == v["id"]
    # Tout scénario peut être livré, pas seulement le scénario de référence.
    variante = api.post(f"/scenarios/{sc['id']}/dupliquer", json={"nom": "V"}, headers=h).json()
    assert not variante["est_reference"]
    assert _livrer(api, h, variante["id"])["livraison"]["habitat_id"] == "simulation-1"


def test_livraison_reservee_aux_editeurs(api):  # noqa: F811
    h = _auth(api, "p@x.y")
    sc = _scenario(api, h)
    lecteur = _designer(api, "l@x.y")
    api.post(f"/scenarios/{sc['id']}/partages", json={"email": "l@x.y", "role": "viewer"}, headers=h)
    r = api.post(f"/scenarios/{sc['id']}/livraisons", json={"habitat_id": "simulation-1"}, headers=lecteur)
    assert r.status_code == 403


def _lien(api, h, sid, monkeypatch):  # noqa: F811
    """Le chemin et le jeton confiés à l'ERP par un export."""
    from app.dependencies import get_livraison_erp_port

    port, recus = get_livraison_erp_port(), []
    livrer = port.livrer
    monkeypatch.setattr(port, "livrer", lambda livrable, designer: recus.append(livrable) or livrer(livrable, designer))
    version = _livrer(api, h, sid)["version"]
    chemin, jeton = recus[0]["lien"].split("#acces=")
    assert chemin == f"/scenarios/{sid}/versions/{version['id']}"
    return version, {"Authorization": f"Bearer {jeton}"}


def test_le_lien_ouvre_cette_version_et_rien_d_autre(api, monkeypatch):  # noqa: F811
    h = _designer(api, "p@x.y")
    sc = _scenario(api, h)
    _element(api, h, sc["id"], 1)
    version, client = _lien(api, h, sc["id"], monkeypatch)
    _element(api, h, sc["id"], 5)  # la suite du travail reste chez le designer
    autre = _livrer(api, h, sc["id"])["version"]
    ailleurs = _scenario(api, h)

    ouvert = f"/scenarios/{sc['id']}/versions/{version['id']}/scenario"
    r = api.get(ouvert, headers=client)
    assert r.status_code == 200, r.text
    assert len(r.json()["elements"]) == 1
    assert "Restanques" not in r.text
    terrain = f"/terrains/{sc['terrain_id']}"
    for chemin in (terrain, f"{terrain}/mnt", f"{terrain}/mnt/altitudes", "/catalogue", "/types-flux"):
        assert api.get(chemin, headers=client).status_code == 200, chemin
    for chemin in (
        f"/scenarios/{sc['id']}", f"/scenarios/{sc['id']}/versions", f"/scenarios/{sc['id']}/partages",
        f"/scenarios/{sc['id']}/versions/{autre['id']}/scenario", "/terrains", "/auth/me", "/livraisons/habitats",
        f"/scenarios/{ailleurs['id']}", f"/terrains/{ailleurs['terrain_id']}", "/referentiel/guildes",
    ):
        assert api.get(chemin, headers=client).status_code == 403, chemin
    for methode, chemin in (("post", f"/scenarios/{sc['id']}/livraisons"), ("put", terrain), ("delete", f"{terrain}/mnt"),
                            ("put", f"/scenarios/{sc['id']}"), ("post", f"/scenarios/{sc['id']}/verrou/acquerir")):
        assert api.request(methode, chemin, headers=client, json={}).status_code == 403, chemin
    faux = {"Authorization": "Bearer pdl_inconnu"}
    assert api.get(ouvert, headers=faux).status_code == 401
    assert api.get(ouvert).status_code == 401


def test_un_export_refuse_n_ouvre_rien(api, session, monkeypatch):  # noqa: F811
    from sqlalchemy import func, select

    from app.dependencies import get_livraison_erp_port
    from app.models import LivraisonVersion
    from app.services.erreurs import ValidationMetierError

    h = _designer(api, "p@x.y")
    sc = _scenario(api, h)

    def refuser(livrable, designer):
        raise ValidationMetierError("non")

    monkeypatch.setattr(get_livraison_erp_port(), "livrer", refuser)
    assert api.post(f"/scenarios/{sc['id']}/livraisons", json={"habitat_id": "simulation-1"}, headers=h).status_code == 422
    assert session.scalar(select(func.count()).select_from(LivraisonVersion)) == 0
