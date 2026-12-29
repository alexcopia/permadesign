"""Modèle numérique de terrain : import (mock), adaptateur IGN (WMS BIL), API."""

import asyncio
from types import SimpleNamespace

import httpx
import numpy as np
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.adapters.altimetrie_ign import (
    COUCHE_LIDAR_HD,
    COUCHE_RGE_ALTI,
    TAILLE_MAX_TUILE,
    AltimetrieIgnAdapter,
)
from app.adapters.altimetrie_mock import AltimetrieMock, altitude_mock
from app.db import get_session
from app.dependencies import get_altimetrie_port
from app.main import app
from app.models import Base, Terrain, User
from app.ports.altimetrie import AltimetrieErreur, AltimetriePort, BboxWgs84, GrilleAltitudes
from app.seed import seed_catalogue
from app.services import mnt as service_mnt
from app.services.reperes import M_PAR_DEG_LAT, local_vers_gps, m_par_deg_lon

CONTOUR_DEMO = [[-3, -3], [26, -2], [28, 11], [16, 24], [-4, 19]]


def _terrain(session, **kw) -> Terrain:
    t = Terrain(nom="T", ancrage_lat=47.6866, ancrage_lon=-0.8724, contour=CONTOUR_DEMO, **kw)
    session.add(t)
    session.flush()
    return t


# --- Service (fournisseur mock) ---------------------------------------------


def test_import_couvre_l_emprise_avec_marge(session):
    terrain = _terrain(session)
    mnt = asyncio.run(service_mnt.importer_mnt(session, terrain, AltimetrieMock()))
    assert mnt.source == "mock"
    assert mnt.pas_m == service_mnt.PAS_MIN_M
    # Contour démo : x ∈ [−4, 28] × 0,4 m = 12,8 m, + 2 × 30 m de marge.
    assert mnt.nb_colonnes == int((12.8 + 60) / 0.5) + 1
    assert len(mnt.altitudes) == mnt.nb_colonnes * mnt.nb_lignes * 4
    assert mnt.alt_min < mnt.alt_max


def test_altitudes_fideles_au_fournisseur(session):
    terrain = _terrain(session)
    mnt = asyncio.run(service_mnt.importer_mnt(session, terrain, AltimetrieMock()))
    alt = service_mnt.altitudes(mnt)
    # Quelques nœuds : altitude stockée ≈ relief analytique au même point GPS.
    for i, j in [(0, 0), (10, 25), (mnt.nb_lignes - 1, mnt.nb_colonnes - 1)]:
        est = mnt.origine_est_m + j * mnt.pas_m
        nord = mnt.origine_nord_m - i * mnt.pas_m
        lat, lon = local_vers_gps(est, nord, terrain.ancrage_lat, terrain.ancrage_lon)
        assert alt[i, j] == pytest.approx(float(altitude_mock(np.array(lat), np.array(lon))), abs=0.02)


def test_altitude_grille_suit_la_rotation(session):
    terrain = _terrain(session, rotation_deg=30)
    asyncio.run(service_mnt.importer_mnt(session, terrain, AltimetrieMock()))
    from app.services.terrains import grille_vers_gps

    lat, lon = grille_vers_gps(10, 5, terrain)
    attendu = float(altitude_mock(np.array(lat), np.array(lon)))
    assert service_mnt.altitude_grille(terrain, 10, 5) == pytest.approx(attendu, abs=0.02)


def test_reimport_remplace_le_mnt(session):
    terrain = _terrain(session)
    premier = asyncio.run(service_mnt.importer_mnt(session, terrain, AltimetrieMock()))
    second = asyncio.run(service_mnt.importer_mnt(session, terrain, AltimetrieMock()))
    assert premier is second and terrain.mnt is second


def test_sans_donnee_leve_une_erreur(session):
    class Vide(AltimetriePort):
        async def grille(self, bbox, largeur, hauteur):
            return GrilleAltitudes(np.full((hauteur, largeur), np.nan, dtype=np.float32), "vide")

    with pytest.raises(AltimetrieErreur):
        asyncio.run(service_mnt.importer_mnt(session, _terrain(session), Vide()))


def test_grand_terrain_pas_borne():
    assert service_mnt.choisir_pas(100, 100) == service_mnt.PAS_MIN_M
    pas = service_mnt.choisir_pas(4000, 4000)  # 16 km² → ~4 m
    assert (4000 / pas) * (4000 / pas) == pytest.approx(service_mnt.POINTS_MAX)


# --- Adaptateur IGN (WMS BIL simulé) -----------------------------------------


def _wms(valeur_par_couche: dict[str, float | None], appels: list):
    """Faux WMS : renvoie une grille BIL constante par couche (None = nodata)."""

    def repondre(requete: httpx.Request) -> httpx.Response:
        p = requete.url.params
        appels.append(p)
        w, h = int(p["WIDTH"]), int(p["HEIGHT"])
        v = valeur_par_couche[p["LAYERS"]]
        grille = np.full((h, w), -99999.0 if v is None else v, dtype="<f4")
        return httpx.Response(200, content=grille.tobytes(), headers={"content-type": "image/x-bil;bits=32"})

    return httpx.MockTransport(repondre)


BBOX = BboxWgs84(47.68, -0.88, 47.69, -0.87)


def test_ign_lidar_complet():
    appels = []
    adapter = AltimetrieIgnAdapter(_wms({COUCHE_LIDAR_HD: 43.5, COUCHE_RGE_ALTI: 42.0}, appels))
    g = asyncio.run(adapter.grille(BBOX, 20, 10))
    assert g.source == "lidar_hd" and g.valeurs.shape == (10, 20)
    assert np.allclose(g.valeurs, 43.5)
    assert len(appels) == 1  # pas de repli nécessaire
    assert appels[0]["BBOX"] == "47.68,-0.88,47.69,-0.87"  # ordre lat,lon (WMS 1.3.0)


def test_ign_repli_rge_alti_hors_couverture_lidar():
    adapter = AltimetrieIgnAdapter(_wms({COUCHE_LIDAR_HD: None, COUCHE_RGE_ALTI: 42.0}, []))
    g = asyncio.run(adapter.grille(BBOX, 8, 8))
    assert g.source == "rge_alti" and np.allclose(g.valeurs, 42.0)


def test_ign_lidar_partiel_complete_par_rge_alti():
    def repondre(requete):
        p = requete.url.params
        w, h = int(p["WIDTH"]), int(p["HEIGHT"])
        grille = np.full((h, w), 42.0, dtype="<f4")
        if p["LAYERS"] == COUCHE_LIDAR_HD:
            grille[:, : w // 2] = 43.5
            grille[:, w // 2 :] = -99999.0
        return httpx.Response(200, content=grille.tobytes())

    g = asyncio.run(AltimetrieIgnAdapter(httpx.MockTransport(repondre)).grille(BBOX, 10, 4))
    assert g.source == "mixte"
    assert np.allclose(g.valeurs[:, :5], 43.5) and np.allclose(g.valeurs[:, 5:], 42.0)


def test_ign_tuilage_des_grandes_emprises():
    appels = []
    adapter = AltimetrieIgnAdapter(_wms({COUCHE_LIDAR_HD: 40.0, COUCHE_RGE_ALTI: 40.0}, appels))
    largeur = TAILLE_MAX_TUILE + 10
    g = asyncio.run(adapter.grille(BBOX, largeur, 5))
    assert g.valeurs.shape == (5, largeur)
    assert [int(a["WIDTH"]) for a in appels] == [TAILLE_MAX_TUILE, 10]
    # Les tuiles se raccordent : la 2e commence où finit la 1re.
    lon_fin_1 = float(appels[0]["BBOX"].split(",")[3])
    lon_debut_2 = float(appels[1]["BBOX"].split(",")[1])
    assert lon_fin_1 == pytest.approx(lon_debut_2)


def test_ign_exception_wms():
    transport = httpx.MockTransport(lambda r: httpx.Response(200, text="<ServiceExceptionReport/>"))
    with pytest.raises(AltimetrieErreur):
        asyncio.run(AltimetrieIgnAdapter(transport).grille(BBOX, 4, 4))


# --- API ---------------------------------------------------------------------


@pytest.fixture
def api():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    with factory() as s:
        seed_catalogue(s)
        s.commit()

    def override():
        s = factory()
        try:
            yield s
            s.commit()
        except Exception:
            s.rollback()
            raise
        finally:
            s.close()

    app.dependency_overrides[get_session] = override
    app.dependency_overrides[get_altimetrie_port] = lambda: AltimetrieMock()
    yield TestClient(app)
    app.dependency_overrides.clear()


def _auth(api, email):
    r = api.post("/auth/register", json={"email": email, "mot_de_passe": "motdepasse", "nom": "U"})
    return {"Authorization": f"Bearer {r.json()['token']}"}


def _designer(api, email):
    """Compte à qui un administrateur a accordé le droit d'exporter vers l'ERP."""
    h = _auth(api, email)
    session = next(api.app.dependency_overrides[get_session]())
    session.scalars(select(User).where(User.email == email)).one().est_designer = True
    session.commit()
    return h


def test_api_cycle_de_vie_mnt(api):
    h = _auth(api, "p@x.y")
    t = api.post("/terrains", json={"nom": "T", "ancrage_lat": 47.6866, "ancrage_lon": -0.8724}, headers=h).json()
    # Import d'office à la création.
    meta = api.get(f"/terrains/{t['id']}/mnt", headers=h)
    assert meta.status_code == 200 and meta.json()["source"] == "mock"
    m = meta.json()
    brut = api.get(f"/terrains/{t['id']}/mnt/altitudes", headers=h)
    assert brut.headers["content-type"] == "application/octet-stream"
    alt = np.frombuffer(brut.content, dtype="<f4")
    assert alt.size == m["nb_colonnes"] * m["nb_lignes"]
    assert alt.min() == pytest.approx(m["alt_min"]) and alt.max() == pytest.approx(m["alt_max"])

    assert api.delete(f"/terrains/{t['id']}/mnt", headers=h).status_code == 204
    assert api.get(f"/terrains/{t['id']}/mnt", headers=h).status_code == 404
    assert api.post(f"/terrains/{t['id']}/mnt", headers=h).status_code == 200


def test_api_gardes_mnt(api):
    h = _auth(api, "p@x.y")
    autre = _auth(api, "a@x.y")
    t = api.post("/terrains", json={"nom": "T", "ancrage_lat": 47.0, "ancrage_lon": -0.8}, headers=h).json()
    assert api.get(f"/terrains/{t['id']}/mnt", headers=autre).status_code == 403
    assert api.get(f"/terrains/{t['id']}/mnt/altitudes", headers=autre).status_code == 403
    assert api.post(f"/terrains/{t['id']}/mnt", headers=autre).status_code == 403
    assert api.delete(f"/terrains/{t['id']}/mnt", headers=autre).status_code == 403


def test_api_fournisseur_indisponible(api):
    class Panne(AltimetriePort):
        async def grille(self, bbox, largeur, hauteur):
            raise AltimetrieErreur("IGN indisponible")

    h = _auth(api, "p@x.y")
    app.dependency_overrides[get_altimetrie_port] = lambda: Panne()
    # La création réussit malgré la panne (import non bloquant)…
    r = api.post("/terrains", json={"nom": "T", "ancrage_lat": 47.0, "ancrage_lon": -0.8}, headers=h)
    assert r.status_code == 201
    tid = r.json()["id"]
    assert api.get(f"/terrains/{tid}/mnt", headers=h).status_code == 404
    # … et l'import explicite remonte une erreur de passerelle.
    r = api.post(f"/terrains/{tid}/mnt", headers=h)
    assert r.status_code == 502 and "IGN" in r.json()["detail"]


# --- Limites du terrain --------------------------------------------------------


def test_api_limites_translation_deplace_l_ancrage(api):
    from app.services.reperes import gps_vers_local

    h = _auth(api, "p@x.y")
    t = api.post("/terrains", json={"nom": "T", "ancrage_lat": 47.6866, "ancrage_lon": -0.8724}, headers=h).json()
    contour = [[0, 0], [10, 0], [10, 10], [0, 10]]
    r = api.put(
        f"/terrains/{t['id']}/limites",
        json={"contour": contour, "translation_est_m": 12.0, "translation_nord_m": -5.0},
        headers=h,
    )
    assert r.status_code == 200, r.text
    t2 = r.json()
    assert t2["contour"] == [[0, 0], [10, 0], [10, 10], [0, 10]]
    # Le nouvel ancrage est à (12 m est, 5 m sud) de l'ancien.
    est, nord = gps_vers_local(t2["ancrage_lat"], t2["ancrage_lon"], 47.6866, -0.8724)
    assert est == pytest.approx(12.0, abs=1e-6) and nord == pytest.approx(-5.0, abs=1e-6)
    # Relief réimporté autour de la nouvelle emprise.
    assert api.get(f"/terrains/{t['id']}/mnt", headers=h).status_code == 200


def test_api_limites_elements_suivent_la_translation(api):
    from app.services.reperes import gps_vers_local

    h = _auth(api, "p@x.y")
    t = api.post("/terrains", json={"nom": "T", "ancrage_lat": 47.6866, "ancrage_lon": -0.8724}, headers=h).json()
    sc = api.post(f"/terrains/{t['id']}/scenarios", json={"nom": "S"}, headers=h).json()
    api.post(f"/scenarios/{sc['id']}/verrou/acquerir", headers=h)
    el = api.post(
        f"/scenarios/{sc['id']}/elements",
        json={"type_catalogue": "element_libre", "primitive_geometrique": "point", "geometrie": {"type": "point", "x": 5, "y": 5}},
        headers=h,
    )
    assert el.status_code == 201, el.text
    api.put(
        f"/terrains/{t['id']}/limites",
        json={"contour": [[0, 0], [10, 0], [10, 10]], "translation_est_m": 20.0, "translation_nord_m": 0.0},
        headers=h,
    )
    # Coordonnées de grille inchangées → position réelle décalée de 20 m vers l'est.
    detail = api.get(f"/scenarios/{sc['id']}", headers=h).json()
    geo = next(e for e in detail["elements"] if e["id"] == el.json()["id"])["geometrie"]
    assert (geo["x"], geo["y"]) == (5, 5)
    t2 = api.get(f"/terrains/{t['id']}", headers=h).json()
    est, _ = gps_vers_local(t2["ancrage_lat"], t2["ancrage_lon"], 47.6866, -0.8724)
    assert est == pytest.approx(20.0, abs=1e-6)


def test_api_limites_reservees_au_proprietaire(api):
    h = _auth(api, "p@x.y")
    autre = _auth(api, "a@x.y")
    t = api.post("/terrains", json={"nom": "T", "ancrage_lat": 47.0, "ancrage_lon": -0.8}, headers=h).json()
    corps = {"contour": [[0, 0], [1, 0], [1, 1]]}
    assert api.put(f"/terrains/{t['id']}/limites", json=corps, headers=autre).status_code == 403
    assert api.put(f"/terrains/{t['id']}/limites", json={"contour": [[0, 0], [1, 0]]}, headers=h).status_code == 422
