import pytest

from app.services.codes import code_de_base, proposer_code

from test_mnt import _auth, api  # noqa: F401 (fixture)


@pytest.mark.parametrize(
    "nom, code",
    [
        ("Tiers-lieu de l'orangerie de Danne", "TLOD"),
        ("Tiers-lieu de Segré (démo)", "TLS"),
        ("test", "TST"),
        ("trigramme", "TRG"),
        ("Ferme Dupont", "FDP"),
        ("Éco", "ECO"),
        ("", "TER"),
    ],
)
def test_code_de_base(nom, code):
    assert code_de_base(nom) == code


def test_doublons_numerotes():
    assert proposer_code("test", set()) == "TST"
    assert proposer_code("test", {"TST"}) == "TST2"
    assert proposer_code("Test", {"TST", "TST2"}) == "TST3"


def test_api_codes(api):  # noqa: F811
    h = _auth(api, "p@x.y")
    pos = {"ancrage_lat": 47.0, "ancrage_lon": -0.8}
    # Code proposé à la création, puis numéroté pour les homonymes.
    codes = [api.post("/terrains", json={"nom": "test", **pos}, headers=h).json()["code"] for _ in range(3)]
    assert codes == ["TST", "TST2", "TST3"]
    assert api.get("/terrains/code-propose", params={"nom": "test"}, headers=h).json() == {"code": "TST4"}
    # Code saisi : normalisé, validé, unique.
    t = api.post("/terrains", json={"nom": "Orangerie", "code": " tlod ", **pos}, headers=h).json()
    assert t["code"] == "TLOD"
    r = api.post("/terrains", json={"nom": "Autre", "code": "TLOD", **pos}, headers=h)
    assert r.status_code == 422 and "TLOD2" in r.json()["detail"]
    assert api.post("/terrains", json={"nom": "X", "code": "AB", **pos}, headers=h).status_code == 422
    # Modification : son propre code reste accepté, celui d'un autre non.
    assert api.put(f"/terrains/{t['id']}", json={"code": "TLOD"}, headers=h).status_code == 200
    assert api.put(f"/terrains/{t['id']}", json={"code": "TST"}, headers=h).status_code == 422
    assert api.put(f"/terrains/{t['id']}", json={"code": "OLD"}, headers=h).json()["code"] == "OLD"
    # Proposition pour un terrain existant : son propre code reste disponible.
    tst = api.get("/terrains", headers=h).json()[0]
    assert api.get("/terrains/code-propose", params={"nom": "test", "terrain_id": tst["id"]}, headers=h).json() == {"code": "TST"}
