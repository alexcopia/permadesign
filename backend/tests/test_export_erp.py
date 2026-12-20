"""Export ERP fondé sur les versions : chaque export est une version
(origine export_erp), base de comparaison du suivant."""

from test_mnt import _auth, api  # noqa: F401 (fixture)
from test_versions import POS, _element


def _scenario_reference(api, h):  # noqa: F811
    t = api.post("/terrains", json={"nom": "Projet", **POS}, headers=h).json()
    sc = api.post(f"/terrains/{t['id']}/scenarios", json={"nom": "Réf"}, headers=h).json()
    api.put(f"/scenarios/{sc['id']}/reference", headers=h)
    return sc


def _exporter(api, h, sid):  # noqa: F811
    r = api.post(f"/scenarios/{sid}/export-erp", headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def test_export_cree_une_version_base_du_suivant(api):  # noqa: F811
    h = _auth(api, "p@x.y")
    sc = _scenario_reference(api, h)
    e1 = _element(api, h, sc["id"], 1)
    e2 = _element(api, h, sc["id"], 5)

    r = _exporter(api, h, sc["id"])
    assert sorted(r["creations"]) == sorted([e1["id"], e2["id"]])
    assert r["version_creee"] and r["version"]["origine"] == "export_erp"
    detail = api.get(f"/scenarios/{sc['id']}", headers=h).json()
    assert detail["version_export_erp"]["id"] == r["version"]["id"]
    # Les références attribuées sont dans la version exportée.
    contenu = api.get(f"/scenarios/{sc['id']}/versions/{r['version']['id']}", headers=h).json()["contenu"]
    assert all(e["reference_externe"] for e in contenu["elements"])

    # Rien de changé : aucun envoi, version réutilisée.
    r2 = _exporter(api, h, sc["id"])
    assert r2["creations"] == r2["mises_a_jour"] == r2["archivages"] == []
    assert not r2["version_creee"] and r2["version"]["id"] == r["version"]["id"]


def test_version_intermediaire_ne_deplace_pas_la_base(api):  # noqa: F811
    """Ancien défaut des points de contrôle : un instantané pris entre deux
    exports faisait passer ses changements pour déjà envoyés."""
    h = _auth(api, "p@x.y")
    sc = _scenario_reference(api, h)
    e1 = _element(api, h, sc["id"], 1)
    _exporter(api, h, sc["id"])

    e3 = _element(api, h, sc["id"], 9)
    api.post(f"/scenarios/{sc['id']}/verrou/acquerir", headers=h)
    api.put(f"/elements/{e1['id']}", json={"nom": "Renommé"}, headers=h)
    api.post(f"/scenarios/{sc['id']}/verrou/liberer", headers=h)
    assert api.post(f"/scenarios/{sc['id']}/versions", json={"nom": "Jalon"}, headers=h).status_code == 201

    r = _exporter(api, h, sc["id"])
    assert r["creations"] == [e3["id"]] and r["mises_a_jour"] == [e1["id"]]
    versions = api.get(f"/scenarios/{sc['id']}/versions", headers=h).json()
    assert [v["origine"] for v in versions] == ["export_erp", "manuelle", "export_erp"]


def test_suppression_archivee(api):  # noqa: F811
    h = _auth(api, "p@x.y")
    sc = _scenario_reference(api, h)
    e1 = _element(api, h, sc["id"], 1)
    reference = _exporter(api, h, sc["id"])["references_attribuees"][str(e1["id"])]
    api.post(f"/scenarios/{sc['id']}/verrou/acquerir", headers=h)
    assert api.delete(f"/elements/{e1['id']}", headers=h).status_code == 204
    api.post(f"/scenarios/{sc['id']}/verrou/liberer", headers=h)
    assert _exporter(api, h, sc["id"])["archivages"] == [reference]
