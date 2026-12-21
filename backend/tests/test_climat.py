import asyncio

import pytest

from app.adapters.climat_mock import ClimatMock

from test_mnt import _auth, api  # noqa: F401 (fixture)


def _climat(lat, lon, alt=None):
    return asyncio.run(ClimatMock().caracteriser(lat, lon, alt))


@pytest.mark.parametrize(
    "lat, lon, zone",
    [
        (47.6866, -0.8724, "Océanique altéré"),  # Anjou
        (48.1, -3.5, "Océanique franc"),  # Bretagne
        (43.6, 3.9, "Méditerranéen"),  # Montpellier
        (48.6, 7.7, "Semi-continental"),  # Strasbourg
        (44.8, -0.6, "Océanique aquitain"),  # Bordeaux
    ],
)
def test_zones_france(lat, lon, zone):
    assert _climat(lat, lon).zone == zone


def test_altitude_refroidit_et_bascule_en_montagne():
    plaine = _climat(45.9, 6.1, 400)
    montagne = _climat(45.9, 6.1, 1500)
    assert montagne.zone == "Montagnard"
    assert montagne.temperature_moyenne_c < plaine.temperature_moyenne_c
    assert montagne.jours_de_gel > plaine.jours_de_gel


def test_rusticite_plus_douce_en_mediterranee():
    assert _climat(43.6, 3.9).rusticite_usda > _climat(48.6, 7.7).rusticite_usda


def test_api_climat(api):  # noqa: F811
    h = _auth(api, "p@x.y")
    autre = _auth(api, "a@x.y")
    t = api.post("/terrains", json={"nom": "T", "ancrage_lat": 47.6866, "ancrage_lon": -0.8724}, headers=h).json()
    r = api.get(f"/terrains/{t['id']}/climat", headers=h)
    assert r.status_code == 200
    c = r.json()
    assert c["zone"] == "Océanique altéré" and c["source"] == "estimation"
    # Altitude moyenne du relief (mock) importé à la création.
    assert c["altitude_m"] is not None
    assert api.get(f"/terrains/{t['id']}/climat", headers=autre).status_code == 403


def test_climat_et_pedologie_en_cache_et_saisie_manuelle(api):  # noqa: F811
    """Spec 11.4 : climat et pédologie mis en cache sur le terrain ; la saisie
    manuelle prime (jamais réestimée d'office) ; « réestimer » y revient."""
    h = _auth(api, "p@x.y")
    autre = _auth(api, "a@x.y")
    t = api.post("/terrains", json={"nom": "T", "ancrage_lat": 47.6866, "ancrage_lon": -0.8724}, headers=h).json()
    base = f"/terrains/{t['id']}"
    c1 = api.get(f"{base}/climat", headers=h).json()
    assert c1["origine"] == "estimation" and c1["maj_le"].endswith(("Z", "+00:00"))
    # Relu depuis le cache (même date de mise à jour).
    assert api.get(f"{base}/climat", headers=h).json()["maj_le"] == c1["maj_le"]
    p = api.get(f"{base}/pedologie", headers=h).json()
    assert p["unite_typologique"] == "Luvisol limoneux" and p["origine"] == "estimation"

    saisie = {**{k: p[k] for k in ("unite_typologique", "texture", "profondeur_cm", "reserve_utile_mm", "drainage")},
              "ph": 7.4, "matiere_organique_pct": 5.0}
    assert api.put(f"{base}/pedologie", json=saisie, headers=autre).status_code == 403
    r = api.put(f"{base}/pedologie", json=saisie, headers=h).json()
    assert (r["ph"], r["origine"], r["source"]) == (7.4, "manuel", "saisie manuelle")
    assert api.get(f"{base}/pedologie", headers=h).json()["ph"] == 7.4
    r = api.post(f"{base}/pedologie/reestimer", headers=h).json()
    assert (r["origine"], r["ph"]) == ("estimation", 6.5)
    assert api.put(f"{base}/climat", json={"zone": "x"}, headers=h).status_code == 422


def test_estimation_suit_l_ancrage_mais_pas_la_saisie(session):
    """L'estimation en cache est refaite si l'ancrage change ; une saisie
    manuelle n'est jamais écrasée d'office."""
    from app.adapters.pedologie_mock import PedologieMock
    from app.models import Terrain
    from app.schemas.climat import ClimatSaisie
    from app.services import caracterisations as service

    t = Terrain(nom="T", ancrage_lat=47.6866, ancrage_lon=-0.8724)
    session.add(t)
    session.flush()
    climat, pedologie = ClimatMock(), PedologieMock()
    saisie = ClimatSaisie(zone="Local", code_koppen="Cfb", rusticite_usda="8a",
                          temperature_moyenne_c=12, precipitations_mm=700, jours_de_gel=30)
    service.saisir(session, t, "climat", saisie)
    asyncio.run(service.obtenir(session, t, "pedologie", pedologie))
    t.ancrage_lat, t.ancrage_lon = 43.6, 3.9
    assert asyncio.run(service.obtenir(session, t, "pedologie", pedologie)).texture == "argilo-calcaire"
    assert asyncio.run(service.obtenir(session, t, "climat", climat)).zone == "Local"


def test_rendement_trace_le_climat_et_la_pedologie_du_terrain(session):
    """L'estimation de rendement reçoit le climat et la pédologie en cache du
    terrain et trace leur origine (spec 6.4, 11.4)."""
    from app.adapters.pedologie_mock import PedologieMock
    from app.adapters.rendement_mock import RendementServiceMock
    from app.schemas.element import RendementEstimation
    from app.schemas.pedologie import PedologieSaisie
    from app.services import caracterisations
    from app.services import rendement

    from test_commentaires import _contexte

    _u, scenario, element = _contexte(session)
    caracterisations.saisir(
        session,
        scenario.terrain,
        "pedologie",
        PedologieSaisie(unite_typologique="Analyse 2026", texture="limoneuse", ph=6.8, profondeur_cm=60,
                        reserve_utile_mm=100, drainage="bon", matiere_organique_pct=4),
    )
    snap = asyncio.run(
        rendement.estimer(session, RendementServiceMock(), element.id, RendementEstimation(),
                          climat_port=ClimatMock(), pedologie_port=PedologieMock())
    )
    utilises = snap.parametres_utilises
    assert utilises["pedologie"] == {"valeur": "Analyse 2026", "origine": "fourni:terrain:manuel"}
    assert utilises["climat"]["origine"] == "fourni:terrain:estimation"
