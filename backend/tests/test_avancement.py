"""Avancement des calculs longs : publié pendant le calcul, effacé ensuite."""

import pytest

from app.services import avancement, generation_baissieres, modele_terrain

from test_modele_terrain import _carre, _poser, _terrain
from test_securite_api import _inscrire, api, fabrique  # noqa: F401


@pytest.fixture
def vus(monkeypatch):
    """Tout ce qui est publié."""
    publies = []
    reel = avancement.suivre

    def espion(scenario_id, *args, **kwargs):
        def noter(suivi):
            def suivre(fait):
                suivi(fait)
                publies.append(avancement.en_cours(scenario_id))

            return suivre

        class Suivi:
            def __enter__(self):
                self.reel = reel(scenario_id, *args, **kwargs)
                return noter(self.reel.__enter__())

            def __exit__(self, *exc):
                return self.reel.__exit__(*exc)

        return Suivi()

    monkeypatch.setattr(avancement, "suivre", espion)
    return publies


def test_le_trace_puis_le_terrassement_montrent_leur_avancement(session, vus):
    scenario = _terrain(session, pente_nord=0.1)
    zone = _poser(session, scenario, "zone_baissieres", _carre(-30, -30, 60), "polygone")
    creees = generation_baissieres.generer(session, zone.id, False)["creees"]
    assert {a.etape for a in vus} == {"trace"}
    nombres = [a.fait for a in vus]
    assert nombres == sorted(nombres) and len(set(nombres)) > 2 and nombres[-1] == len(creees)
    assert vus[0].surface_m2 == pytest.approx(3600) and vus[0].total is None
    assert avancement.en_cours(scenario.id) is None

    vus.clear()
    session.expire_all()
    modele_terrain.a_jour(session, scenario)
    assert [a.fait for a in vus] == list(range(len(creees) + 1))
    assert {(a.etape, a.total) for a in vus} == {("terrassement", len(creees))}
    assert vus[0].surface_m2 == pytest.approx(3600)
    assert avancement.en_cours(scenario.id) is None


def test_efface_apres_un_echec_et_sans_effacer_un_calcul_simultane():
    with avancement.suivre(7, avancement.TERRASSEMENT, total=10) as autre:
        autre(3)
        with pytest.raises(RuntimeError):
            with avancement.suivre(7, avancement.TERRASSEMENT, total=10) as suivi:
                suivi(5)
                assert avancement.en_cours(7).fait == 5
                raise RuntimeError
        assert avancement.en_cours(7).fait == 3
    assert avancement.en_cours(7) is None


def test_route(api):  # noqa: F811
    r = api.post("/auth/login", json={"email": "demo@permacopia.fr", "mot_de_passe": "demo1234"})
    demo = {"Authorization": f"Bearer {r.json()['token']}"}
    assert api.get("/scenarios/1/avancement", headers=demo).json() is None
    with avancement.suivre(1, avancement.TRACE, surface_m2=820_000.0) as suivi:
        suivi(143)
        assert api.get("/scenarios/1/avancement", headers=demo).json() == {
            "etape": "trace", "fait": 143, "total": None, "surface_m2": 820_000.0,
        }
        assert api.get("/scenarios/1/avancement", headers=_inscrire(api)).status_code == 403
