"""Modelé du terrain : patchs Δz des ouvrages et volumes en place."""

import base64
import math
from datetime import datetime, timezone

import numpy as np
import pytest
import shapely

from app.models import MntTerrain, Scenario, Terrain
from app.schemas.element import ElementCreate, ElementUpdate
from app.services import elements as elements_service
from app.services import modele_terrain as service
from app.services.modele_terrain import echantillonner

PAS_MNT = 0.5
DEMI_COTE_M = 40.0


def _terrain(session, pente_nord: float = 0.0) -> Scenario:
    """Terrain à cellules de 1 m (grille = mètres ; nord = −y), MNT plan
    z = 40 + pente_nord · nord."""
    terrain = Terrain(nom="T", ancrage_lat=47.0, ancrage_lon=-0.8, taille_cellule_m=1.0)
    session.add(terrain)
    session.flush()
    n = int(2 * DEMI_COTE_M / PAS_MNT) + 1
    nord = DEMI_COTE_M - np.arange(n) * PAS_MNT
    z = 40.0 + pente_nord * np.repeat(nord[:, None], n, axis=1)
    session.add(
        MntTerrain(
            terrain_id=terrain.id,
            source="mock",
            pas_m=PAS_MNT,
            origine_est_m=-DEMI_COTE_M,
            origine_nord_m=DEMI_COTE_M,
            nb_colonnes=n,
            nb_lignes=n,
            altitudes=z.astype("<f4").tobytes(),
            alt_min=float(z.min()),
            alt_max=float(z.max()),
            importe_le=datetime.now(timezone.utc),
        )
    )
    scenario = Scenario(terrain_id=terrain.id, nom="S", est_reference=True)
    session.add(scenario)
    session.flush()
    session.refresh(terrain)
    return scenario


def _poser(session, scenario, type_slug, geometrie, primitive, attributs=None):
    return elements_service.creer_element(
        session,
        scenario.id,
        ElementCreate(
            type_catalogue=type_slug,
            primitive_geometrique=primitive,
            geometrie=geometrie,
            attributs=attributs or {},
        ),
    )


def _carre(x0, y0, cote):
    return {"type": "polygone", "points": [[x0, y0], [x0 + cote, y0], [x0 + cote, y0 + cote], [x0, y0 + cote]]}


def _altitude_projetee(scenario: Scenario, est: float, nord: float) -> float:
    mnt = scenario.terrain.mnt
    e, n = np.array([est]), np.array([nord])
    z = echantillonner(
        service.altitudes_mnt(mnt).astype(np.float64), mnt.origine_est_m, mnt.origine_nord_m, mnt.pas_m, e, n, True
    )[0]
    for el in scenario.elements:
        m = el.modele_terrain
        if m is None:
            continue
        d = service.lire_deltas(m).astype(np.float64)
        z += echantillonner(d, m.origine_est_m, m.origine_nord_m, m.pas_m, e, n, False)[0]
    return float(z)


def test_plateforme_en_remblai_sur_sol_plat(session):
    scenario = _terrain(session)
    e = _poser(session, scenario, "terrassement", _carre(-5, -5, 10), "polygone", {"altitude_cible_m": 41, "pente_talus": 1.5})
    service.a_jour(session, scenario)
    m = e.modele_terrain
    # Plateforme 10 × 10 × 1 m + talus : prismes (0,75 m² × 40 m) + 4 quarts de cône.
    attendu = 100 + 0.75 * 40 + math.pi * 1.5**2 / 3
    assert m.remblai_m3 == pytest.approx(attendu, rel=0.03)
    assert m.deblai_m3 == pytest.approx(0, abs=0.01)
    assert m.cote_cible_m == 41
    assert _altitude_projetee(scenario, 0, 0) == pytest.approx(41, abs=0.01)


def test_cote_d_equilibre_sur_une_pente(session):
    scenario = _terrain(session, pente_nord=0.1)
    e = _poser(session, scenario, "terrassement", _carre(-5, -5, 10), "polygone")
    service.a_jour(session, scenario)
    m = e.modele_terrain
    # Sans cote saisie : déblai = remblai, plateforme vers l'altitude du centre.
    assert m.deblai_m3 > 1
    assert m.deblai_m3 == pytest.approx(m.remblai_m3, rel=0.02)
    assert m.cote_cible_m == pytest.approx(40.0, abs=0.05)


def test_mare_ronde_berges_douces(session):
    scenario = _terrain(session)
    e = _poser(
        session, scenario, "mare", {"type": "cercle", "centre_x": 0, "centre_y": 0, "rayon": 5}, "cercle",
        {"profondeur_m": 1},
    )
    service.a_jour(session, scenario)
    # Fond plat (r < 2 m) + berges 1V/3H : π·2² + 2π/3·∫₂⁵(5r − r²)dr.
    attendu = math.pi * 4 + 2 * math.pi / 3 * 13.5
    assert e.modele_terrain.deblai_m3 == pytest.approx(attendu, rel=0.03)
    assert e.modele_terrain.remblai_m3 == 0
    assert _altitude_projetee(scenario, 0, 0) == pytest.approx(39, abs=0.02)


def test_fosse_section_trapezoidale(session):
    scenario = _terrain(session)
    e = _poser(
        session, scenario, "fosse", {"type": "ligne", "points": [[-10, 0], [10, 0]], "mode": "angulaire"}, "ligne",
        {"largeur_m": 0.6, "profondeur_m": 0.4},
    )
    service.a_jour(session, scenario)
    # Section (0,2 + 0,6)/2 × 0,4 = 0,16 m² sur 20 m, + extrémités arrondies.
    assert e.modele_terrain.deblai_m3 == pytest.approx(0.16 * 20 + 0.054, rel=0.03)


def test_baissiere_bourrelet_aval(session):
    # Pente vers le sud (nord haut) ; baissière d'est en ouest, à nord = 0.
    scenario = _terrain(session, pente_nord=0.1)
    e = _poser(
        session, scenario, "baissiere", {"type": "ligne", "points": [[-10, 0], [10, 0]], "mode": "angulaire"},
        "ligne", {"largeur_m": 1.2, "profondeur_m": 0.4},
    )
    service.a_jour(session, scenario)
    m = e.modele_terrain
    assert abs(m.deblai_m3 - m.remblai_m3) / m.deblai_m3 < 0.05
    # Le bourrelet (Δz > 0) est côté aval, au sud (nord < 0).
    assert _altitude_projetee(scenario, 0, -1.2) - 40 + 0.12 == pytest.approx(0.4, abs=0.02)
    assert _altitude_projetee(scenario, 0, 1.2) == pytest.approx(40.12, abs=0.01)


def test_mare_creusee_dans_une_plateforme(session):
    scenario = _terrain(session)
    _poser(session, scenario, "terrassement", _carre(-8, -8, 16), "polygone", {"altitude_cible_m": 41})
    _poser(
        session, scenario, "mare", {"type": "cercle", "centre_x": 0, "centre_y": 0, "rayon": 4}, "cercle",
        {"profondeur_m": 1},
    )
    service.a_jour(session, scenario)
    # La mare part de la plateforme (41 m), pas du terrain naturel.
    assert _altitude_projetee(scenario, 0, 0) == pytest.approx(40, abs=0.02)
    bilan = service.bilan(scenario)
    assert bilan["solde_m3"] == pytest.approx(bilan["deblai_m3"] - bilan["remblai_m3"])


def test_recalcul_seulement_si_les_entrees_changent(session):
    scenario = _terrain(session)
    e = _poser(session, scenario, "mare", {"type": "cercle", "centre_x": 0, "centre_y": 0, "rayon": 3}, "cercle")
    assert service.a_jour(session, scenario) is True
    assert service.a_jour(session, scenario) is False
    avant = e.modele_terrain.deblai_m3
    elements_service.modifier_element(session, e.id, ElementUpdate(attributs={"profondeur_m": 0.5}))
    assert service.a_jour(session, scenario) is True
    assert e.modele_terrain.deblai_m3 < avant
    # Ouvrage supprimé : le modelé du scénario disparaît avec lui.
    elements_service.supprimer_element(session, e.id)
    session.refresh(scenario)
    assert service.a_jour(session, scenario) is True
    assert service.bilan(scenario)["deblai_m3"] == 0


def _etat(scenario):
    """Tout ce qui est enregistré du modelé, hors date."""
    champs = [c.key for c in type(scenario.elements[0]).modele_terrain.property.mapper.column_attrs if c.key != "calcule_le"]
    return {
        e.id: {c: getattr(e.modele_terrain, c) for c in champs} for e in scenario.elements if e.modele_terrain
    }


def test_ne_reprend_que_ce_qui_change_et_rend_le_calcul_complet(session, monkeypatch):
    scenario = _terrain(session, pente_nord=0.02)
    ligne = lambda x, y: {"type": "ligne", "points": [[x, y], [x + 12, y + 1], [x + 24, y]], "mode": "courbe"}  # noqa: E731
    plateformes = [
        _poser(session, scenario, "terrassement", _carre(x, -30, 10), "polygone", {"altitude_cible_m": z})
        for x, z in ((-40, 101.5), (-33, 99.0))  # la seconde entame la première
    ]
    mare = _poser(session, scenario, "mare", _carre(20, 20, 8), "polygone")
    fosse = _poser(session, scenario, "fosse", ligne(-40, 30), "ligne")
    haute = _poser(session, scenario, "baissiere", ligne(-38, -24), "ligne", {"trop_plein": "A"})
    voisine = _poser(session, scenario, "baissiere", ligne(-30, -23), "ligne", {"trop_plein": "B"})
    loin = _poser(session, scenario, "baissiere", ligne(10, -10), "ligne")

    calcules = []
    reel = service.calculer_element
    monkeypatch.setattr(service, "calculer_element", lambda e, *a: calcules.append(e.id) or reel(e, *a))

    def reprises() -> set[int]:
        """Ouvrages recalculés ; vérifie que le résultat est celui d'un calcul complet."""
        session.expire_all()
        calcules.clear()
        assert service.a_jour(session, scenario)
        repris, partiel = set(calcules), _etat(scenario)
        for e in scenario.elements:
            if e.modele_terrain:
                e.modele_terrain.empreinte_entrees = None
        calcules.clear()
        service.recalculer(session, scenario)
        assert set(calcules) == {e.id for e in scenario.elements} and _etat(scenario) == partiel
        return repris

    def modifier(e, **attributs):
        elements_service.modifier_element(session, e.id, ElementUpdate(attributs={**(e.attributs or {}), **attributs}))

    tous = {e.id for e in (*plateformes, mare, fosse, haute, voisine, loin)}
    assert reprises() == tous
    modifier(mare, profondeur_m=0.6)
    assert reprises() == {mare.id}
    modifier(fosse, profondeur_m=0.6)
    assert reprises() == {fosse.id}
    # Une baissière : elle, et celle qui la touche et la suit.
    modifier(haute, profondeur_m=0.45)
    assert reprises() == {haute.id, voisine.id}
    modifier(voisine, profondeur_m=0.45)
    assert reprises() == {voisine.id}
    # Un terrassement : tous les terrassements, et les baissières posées dessus.
    modifier(plateformes[0], altitude_cible_m=98.0)
    assert reprises() == {*(p.id for p in plateformes), haute.id, voisine.id}
    # Un ouvrage disparu change le relief de ceux qui le touchaient.
    elements_service.supprimer_element(session, haute.id)
    assert reprises() == {voisine.id}
    elements_service.restaurer_element(session, haute.id)
    assert reprises() == {haute.id, voisine.id}
    # Le relief initial change : tout est à refaire.
    scenario.terrain.mnt.pas_m *= 1.01
    session.flush()
    assert reprises() == tous


@pytest.mark.parametrize("points", [[(0, 0), (40, 25), (70, 20)], [(0, 0), (30, 0), (30, 2), (0, 2.5)]])
def test_distance_limitee_a_la_bande_utile(points):
    ligne = shapely.LineString(points).segmentize(0.7)
    grille = service.grille_sur(ligne.bounds, 3.0, 0.3)
    est, nord = grille.coordonnees()
    exacte = shapely.distance(ligne, shapely.points(est, nord))
    d = service.distance_proche(ligne, grille, 1.5)
    assert np.array_equal(d[exacte <= 1.5], exacte[exacte <= 1.5])
    assert (d[exacte > 1.5] > 1.5).all() and np.isinf(d).any()


def test_relit_un_modele_enregistre_sans_compression(session):
    scenario = _terrain(session)
    e = _poser(session, scenario, "mare", _carre(0, 0, 8), "polygone")
    service.a_jour(session, scenario)
    m = e.modele_terrain
    deltas = service.lire_deltas(m)
    assert deltas.min() < 0 and len(m.deltas) < deltas.nbytes
    m.deltas = deltas.tobytes()
    assert np.array_equal(service.lire_deltas(m), deltas)


def test_sans_mnt_pas_de_modele(session):
    terrain = Terrain(nom="T", ancrage_lat=47.0, ancrage_lon=-0.8)
    session.add(terrain)
    session.flush()
    scenario = Scenario(terrain_id=terrain.id, nom="S")
    session.add(scenario)
    session.flush()
    e = _poser(session, scenario, "mare", {"type": "cercle", "centre_x": 0, "centre_y": 0, "rayon": 3}, "cercle")
    service.a_jour(session, scenario)
    assert e.modele_terrain is None
    assert service.bilan(scenario) == {"deblai_m3": 0, "remblai_m3": 0, "solde_m3": 0}


def test_api_modele_terrain(session):
    from fastapi.testclient import TestClient
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool

    from app.db import get_session
    from app.main import app
    from app.models import Base
    from app.seed import seed_catalogue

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
        finally:
            s.close()

    app.dependency_overrides[get_session] = override
    try:
        api = TestClient(app)

        def auth(email):
            r = api.post("/auth/register", json={"email": email, "mot_de_passe": "motdepasse", "nom": email})
            return {"Authorization": f"Bearer {r.json()['token']}"}

        h = auth("p@x.y")
        t = api.post("/terrains", json={"nom": "T", "ancrage_lat": 47.6866, "ancrage_lon": -0.8724}, headers=h).json()
        sc = api.post(f"/terrains/{t['id']}/scenarios", json={"nom": "S"}, headers=h).json()
        # Relief importé (simulé) dès la création du terrain.
        assert api.get(f"/scenarios/{sc['id']}/modele-terrain", headers=h).json()["disponible"] is True
        api.post(f"/scenarios/{sc['id']}/verrou/acquerir", headers=h)
        r = api.post(
            f"/scenarios/{sc['id']}/elements",
            json={
                "type_catalogue": "mare",
                "primitive_geometrique": "cercle",
                "geometrie": {"type": "cercle", "centre_x": 10, "centre_y": 10, "rayon": 6},
                "attributs": {"profondeur_m": 0.8},
            },
            headers=h,
        )
        assert r.status_code == 201
        modele = api.get(f"/scenarios/{sc['id']}/modele-terrain", headers=h).json()
        assert modele["disponible"] and len(modele["patchs"]) == 1
        p = modele["patchs"][0]
        deltas = np.frombuffer(base64.b64decode(p["deltas_b64"]), dtype="<f4")
        assert deltas.size == p["nb_lignes"] * p["nb_colonnes"]
        assert deltas.min() == pytest.approx(-0.8, abs=0.05)
        assert modele["bilan"]["deblai_m3"] == pytest.approx(p["deblai_m3"]) and p["deblai_m3"] > 1
        detail = api.get(f"/scenarios/{sc['id']}", headers=h).json()
        assert detail["elements"][0]["modele_terrain"]["deblai_m3"] == p["deblai_m3"]
        # Lecture réservée aux personnes habilitées sur le scénario.
        assert api.get(f"/scenarios/{sc['id']}/modele-terrain", headers=auth("a@x.y")).status_code == 403
    finally:
        app.dependency_overrides.clear()
