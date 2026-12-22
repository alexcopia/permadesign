"""Baissières : tracé automatique d'une zone, trop-plein, repères, modelé."""

import json

import numpy as np
import pytest
import shapely
from alembic import command
from sqlalchemy import create_engine, text

from app.migrations import config_alembic
from app.models import Element, Signalement
from app.schemas.element import ElementUpdate
from app.services import baissieres, generation_baissieres, modele_terrain, trace_baissieres
from app.services import elements as elements_service
from app.services.erreurs import ConflitError, ValidationMetierError
from app.services.geometrie import echantillonner_ligne

from test_modele_terrain import _altitude_projetee, _carre, _poser, _terrain

ZONE = shapely.box(0, 0, 60, 60)


def _plan(pente_nord):
    return lambda est, nord: 40.0 + pente_nord * nord


def _bosse(est, nord):
    """Versant vers le sud, creusé d'un vallon au milieu."""
    return 40.0 + 0.1 * nord - 1.0 * np.exp(-(((est - 30) / 8) ** 2))


def _courbe(trace) -> np.ndarray:
    return np.array(echantillonner_ligne(trace.points.tolist(), "courbe"))


# --- Tracé --------------------------------------------------------------------


@pytest.mark.parametrize("pente,attendu", [(0.5, 20), (2, 20), (8.5, 12.5), (15, 5), (40, 5)])
def test_espacement_selon_la_pente(pente, attendu):
    assert trace_baissieres.espacement_conseille(pente) == pytest.approx(attendu)


def test_versant_regulier_niveaux_et_cascade_alternee():
    r = trace_baissieres.tracer(ZONE, _plan(0.15), 1.0)
    assert r.pente_pct == pytest.approx(15, abs=0.1)
    assert r.espacement_m == pytest.approx(5, abs=0.1)
    assert r.denivele_m == pytest.approx(0.75)
    nords = [t.points[:, 1].mean() for t in r.traces]
    assert np.diff(nords) == pytest.approx(-5, abs=0.2)  # de haut en bas, tous les 5 m
    assert [t.trop_plein for t in r.traces[:4]] == ["B", "A", "B", "A"]
    for t in r.traces:
        assert np.ptp(_courbe(t)[:, 1]) < 0.1  # de niveau
        assert t.points[0, 0] < t.points[-1, 0]  # A à l’ouest : aval (sud) à droite


def test_les_baissieres_suivent_un_vallon():
    r = trace_baissieres.tracer(ZONE, _bosse, 1.0)
    longues = [t for t in r.traces if shapely.LineString(t.points).length > 40]
    assert longues
    for t in longues:
        c = _courbe(t)
        z = _bosse(c[:, 0], c[:, 1])
        assert np.ptp(z) < 0.35  # de niveau au micro-relief lissé près
        milieu = c[np.argmin(np.abs(c[:, 0] - 30)), 1]
        assert milieu > c[[0, -1], 1].mean() + 4  # remonte vers l'amont dans le creux


def test_pente_facultative_vers_le_trop_plein():
    r = trace_baissieres.tracer(ZONE, _plan(0.1), 1.0, pente_pct=0.5)
    for t in r.traces:
        z = _plan(0.1)(*_courbe(t)[[0, -1]].T)
        amont, aval = z if t.trop_plein == "B" else z[::-1]
        longueur = shapely.LineString(t.points).length
        assert (amont - aval) / longueur == pytest.approx(0.005, abs=0.001)


def test_denivele_choisi_et_garde_fou():
    r = trace_baissieres.tracer(ZONE, _plan(0.1), 1.0, denivele=2.0)
    assert r.espacement_m == pytest.approx(20, abs=0.2)
    assert len({t.rang for t in r.traces}) == 3
    with pytest.raises(trace_baissieres.TropDeNiveaux):
        trace_baissieres.tracer(ZONE, _plan(0.5), 1.0, denivele=0.05)


def test_sans_relief_paralleles_tous_les_12_m():
    r = trace_baissieres.tracer(shapely.box(0, 0, 80, 40), None, 1.0)
    assert r.denivele_m is None and r.espacement_m == 12
    assert np.abs(np.diff([t.points[0, 1] for t in r.traces])) == pytest.approx(12)
    assert [t.trop_plein for t in r.traces] == ["B", "A", "B"]


def test_contourne_les_obstacles_et_reste_dans_la_zone():
    mare = shapely.Point(30, 30).buffer(6)
    r = trace_baissieres.tracer(ZONE, _plan(0.1), 1.0, obstacles=mare)
    for t in r.traces:
        ligne = shapely.LineString(_courbe(t))
        assert ligne.distance(mare) > 1.0
        assert ZONE.contains(ligne)


# --- Pentes inversées -----------------------------------------------------------


def _mnt_grossier(cote=640.0, pas=8.0):
    """Relief vallonné et bosselé, connu tous les 8 m seulement (grand terrain)."""
    n = int(cote / pas) + 1
    nord, est = np.meshgrid(cote / 2 - np.arange(n) * pas, np.arange(n) * pas - cote / 2, indexing="ij")
    alea = np.random.default_rng(3).normal(0, 0.15, (n, n))
    return 60 + 0.05 * nord + 2 * np.sin(est / 45) * np.cos(nord / 60) + alea, pas, cote


def _relief_grossier(terrain):
    z, pas, cote = _mnt_grossier()
    mnt = terrain.mnt
    mnt.pas_m, mnt.origine_est_m, mnt.origine_nord_m = pas, -cote / 2, cote / 2
    mnt.nb_lignes, mnt.nb_colonnes = z.shape
    mnt.altitudes = z.astype("<f4").tobytes()


def _altitude_grossiere(est, nord):
    z, pas, cote = _mnt_grossier()
    return modele_terrain.echantillonner(z, -cote / 2, cote / 2, pas, np.asarray(est), np.asarray(nord), True)


def _sol_du_plan(altitude, p):
    """Sol lissé tel que le lit le plan (frontend, creerSolLisse), récrit à part : le
    tracé ne doit pas être jugé par son propre lissage."""
    i, j = np.floor(p[:, 0]), np.floor(p[:, 1])
    de, dn = (d.ravel() for d in np.meshgrid(np.arange(-5, 6), np.arange(-5, 6)))
    poids = np.exp(-(de**2 + dn**2) / 8)

    def noeud(a, b):
        return (altitude(a[:, None] + de, b[:, None] + dn) * poids).sum(axis=1) / poids.sum()

    te, tn = p[:, 0] - i, p[:, 1] - j
    sud = noeud(i, j) * (1 - te) + noeud(i + 1, j) * te
    return sud * (1 - tn) + (noeud(i, j + 1) * (1 - te) + noeud(i + 1, j + 1) * te) * tn


def _remontee_max(altitude, trace) -> float:
    """Plus forte remontée du sol dans le sens de l'eau."""
    ligne = shapely.LineString(_courbe(trace))
    s = np.linspace(0, ligne.length, int(ligne.length) + 2)
    z = _sol_du_plan(altitude, shapely.get_coordinates(shapely.line_interpolate_point(ligne, s)))
    if trace.trop_plein == "A":
        z = z[::-1]
    return float((z - np.minimum.accumulate(z)).max())


@pytest.mark.parametrize("pente_pct", [0.0, 0.5])
@pytest.mark.parametrize(
    "zone,altitude", [(shapely.box(-150, -150, 150, 150), _altitude_grossiere), (ZONE, _bosse)], ids=["8 m", "fin"]
)
def test_aucune_pente_inversee_quel_que_soit_le_relief(zone, altitude, pente_pct):
    r = trace_baissieres.tracer(zone, altitude, 1.0, pente_pct=pente_pct)
    assert len(r.traces) >= 5
    # Le plan alerte à 5 cm de remontée.
    assert max(_remontee_max(altitude, t) for t in r.traces) < 0.05
    dans = zone.buffer(0.01)
    assert all(dans.contains(shapely.LineString(_courbe(t))) for t in r.traces)


def test_en_pente_une_longue_baissiere_est_coupee_avant_de_rejoindre_la_suivante():
    large = shapely.box(0, 0, 400, 60)
    r = trace_baissieres.tracer(large, _plan(0.1), 1.0, pente_pct=0.5)
    descentes = [0.005 * shapely.LineString(t.points).length for t in r.traces]
    assert max(descentes) <= 0.5 * r.denivele_m + 0.01
    assert len(r.traces) > len({t.rang for t in r.traces})


def test_remontees_suit_la_regle_du_plan():
    # Descend, remonte de 20 cm, redescend ; puis 4 cm, qui ne comptent pas.
    z = np.array([10, 9.9, 9.8, 9.9, 10.0, 9.7, 9.74, 9.6])
    assert trace_baissieres.remontees(z) == [(2, 4)]
    assert trace_baissieres.remontees(np.linspace(0, 1, 5)) == [(0, 4)]


def test_zone_trop_grande_refusee():
    with pytest.raises(trace_baissieres.ZoneTropGrande):
        trace_baissieres.tracer(shapely.box(0, 0, 5000, 5000), _plan(0.1), 1.0)


# --- Zone de baissières ---------------------------------------------------------


def _zone(session, scenario, attributs=None):
    return _poser(session, scenario, "zone_baissieres", _carre(-30, -30, 60), "polygone", attributs)


def _generer(session, zone, ecraser=False):
    r = generation_baissieres.generer(session, zone.id, ecraser)
    session.expire_all()
    return r


def test_generation_numerote_et_retient_le_denivele(session):
    scenario = _terrain(session, pente_nord=0.1)
    zone = _zone(session, scenario, {"largeur_m": 0.8, "profondeur_m": 0.4})
    r = _generer(session, zone)
    creees = [session.get(Element, i) for i in r["creees"]]
    assert r["suit_le_relief"] and r["supprimees"] == []
    assert [e.attributs["numero"] for e in creees] == list(range(1, len(creees) + 1))
    assert {e.parent_id for e in creees} == {zone.id}
    assert all(e.attributs["largeur_m"] == 0.8 and e.geometrie["mode"] == "courbe" for e in creees)
    assert zone.attributs["denivele_m"] == pytest.approx(1.08, abs=0.02)  # 10 % : 10,8 m
    assert not any(baissieres.retouchee(e) for e in creees)


def test_regenerer_demande_confirmation_apres_retouche_et_s_annule(session):
    scenario = _terrain(session, pente_nord=0.1)
    zone = _zone(session, scenario)
    premieres = _generer(session, zone)["creees"]
    # Sans retouche : remplacées sans question.
    r = _generer(session, zone)
    assert r["supprimees"] == premieres

    retouche = session.get(Element, r["creees"][0])
    points = [list(p) for p in retouche.geometrie["points"]]
    points[0][1] += 2
    elements_service.modifier_element(
        session, retouche.id, ElementUpdate(geometrie={**retouche.geometrie, "points": points})
    )
    with pytest.raises(ConflitError):
        _generer(session, zone)
    remplacees = _generer(session, zone, ecraser=True)
    # Annulation : les nouvelles partent, les anciennes reviennent, retouche et numéro compris.
    for i in remplacees["creees"]:
        elements_service.supprimer_element(session, i)
    for i in remplacees["supprimees"]:
        elements_service.restaurer_element(session, i)
    rendue = session.get(Element, retouche.id)
    assert rendue.geometrie["points"][0] == points[0]
    assert rendue.attributs["numero"] == 1 and rendue.parent_id == zone.id


def test_dimensions_de_la_zone_transmises_sauf_retouche(session):
    scenario = _terrain(session, pente_nord=0.1)
    zone = _zone(session, scenario, {"largeur_m": 1.0, "profondeur_m": 0.4})
    a, b, *_ = _generer(session, zone)["creees"]
    retouchee = session.get(Element, b)
    elements_service.modifier_element(
        session, b, ElementUpdate(attributs={**retouchee.attributs, "largeur_m": 1.4})
    )
    elements_service.modifier_element(session, zone.id, ElementUpdate(attributs={**zone.attributs, "largeur_m": 0.7}))
    assert session.get(Element, a).attributs["largeur_m"] == 0.7
    assert not baissieres.retouchee(session.get(Element, a))
    assert session.get(Element, b).attributs["largeur_m"] == 1.4


def test_la_zone_ne_signale_pas_ce_qu_elle_recouvre(session):
    scenario = _terrain(session)
    fonctionnelle = _poser(session, scenario, "zone_fonctionnelle", _carre(-10, -10, 20), "polygone")
    mare = _poser(session, scenario, "mare", {"type": "cercle", "centre_x": 0, "centre_y": 0, "rayon": 3}, "cercle")
    _zone(session, scenario)
    assert mare.zones_fonctionnelles_ids == [fonctionnelle.id]
    assert session.query(Signalement).count() == 0


def test_seule_une_zone_se_genere(session):
    scenario = _terrain(session)
    mare = _poser(session, scenario, "mare", {"type": "cercle", "centre_x": 0, "centre_y": 0, "rayon": 3}, "cercle")
    with pytest.raises(ValidationMetierError):
        generation_baissieres.generer(session, mare.id, False)


def test_zone_sans_relief(session):
    scenario = _terrain(session)
    session.delete(scenario.terrain.mnt)
    session.flush()
    session.expire_all()
    zone = _zone(session, scenario)
    r = _generer(session, zone)
    assert not r["suit_le_relief"] and len(r["creees"]) == 5
    assert zone.attributs["espacement_m"] == 12 and "denivele_m" not in zone.attributs


def test_le_trace_suit_le_terrassement(session):
    scenario = _terrain(session, pente_nord=0.1)
    _poser(session, scenario, "terrassement", _carre(-25, -25, 50), "polygone", {"altitude_cible_m": 40})
    zone = _zone(session, scenario)
    patchs = generation_baissieres.terrassements(scenario)
    assert len(patchs) == 1  # le sol de référence est la plateforme


# --- Baissière posée à la main --------------------------------------------------


LIGNE = {"type": "ligne", "points": [[-10, 0], [10, 0]], "mode": "angulaire"}


def test_defauts_selon_la_taille_du_terrain(session):
    scenario = _terrain(session)
    scenario.terrain.contour = [[0, 0], [20, 0], [20, 20], [0, 20]]  # 400 m²
    e = _poser(session, scenario, "baissiere", LIGNE, "ligne")
    assert (e.attributs["largeur_m"], e.attributs["profondeur_m"], e.attributs["hauteur_bourrelet_m"]) == (0.6, 0.3, 0.3)
    scenario.terrain.contour = [[0, 0], [200, 0], [200, 200], [0, 200]]  # 4 ha
    e = _poser(session, scenario, "baissiere", LIGNE, "ligne", {"profondeur_m": 0.4})
    assert (e.attributs["largeur_m"], e.attributs["profondeur_m"], e.attributs["hauteur_bourrelet_m"]) == (1.5, 0.4, 0.4)


def test_numeros_uniques_et_trop_plein_au_plus_bas(session):
    scenario = _terrain(session, pente_nord=0.1)
    # Du nord (haut) vers le sud (bas) : la grille descend vers +y.
    a = _poser(session, scenario, "baissiere", {**LIGNE, "points": [[0, -10], [0, 10]]}, "ligne")
    b = _poser(session, scenario, "baissiere", {**LIGNE, "points": [[5, 10], [5, -10]]}, "ligne", dict(a.attributs))
    assert a.attributs["trop_plein"] == "B"
    assert (a.attributs["numero"], b.attributs["numero"]) == (1, 2)  # la copie change de numéro
    elements_service.supprimer_element(session, a.id)
    c = _poser(session, scenario, "baissiere", {**LIGNE, "points": [[9, 10], [9, -10]]}, "ligne")
    assert c.attributs["numero"] == 1 and c.attributs["trop_plein"] == "A"
    # Rendue, la première cède son numéro repris entre-temps.
    assert elements_service.restaurer_element(session, a.id).attributs["numero"] == 3


def test_bourrelet_ouvert_au_trop_plein_et_ferme_a_l_autre_bout(session):
    scenario = _terrain(session, pente_nord=0.1)
    # Grille : nord = −y ; aval au sud. Trop-plein B, à l'est.
    e = _poser(
        session, scenario, "baissiere", LIGNE, "ligne",
        {"largeur_m": 1.2, "profondeur_m": 0.4, "hauteur_bourrelet_m": 0.4, "trop_plein": "B"},
    )
    modele_terrain.a_jour(session, scenario)
    sol = lambda nord: 40 + 0.1 * nord  # noqa: E731
    assert _altitude_projetee(scenario, 0, -1.2) - sol(-1.2) == pytest.approx(0.4, abs=0.03)
    assert _altitude_projetee(scenario, 9.8, -1.2) - sol(-1.2) == pytest.approx(0, abs=0.02)  # ouvert
    assert _altitude_projetee(scenario, -11.2, 0) - sol(0) > 0.3  # fermé
    assert e.modele_terrain.deblai_m3 == pytest.approx(2 / 3 * 1.2 * 0.4 * 20, rel=0.05)


def test_hauteur_du_bourrelet(session):
    scenario = _terrain(session, pente_nord=0.1)
    e = _poser(
        session, scenario, "baissiere", LIGNE, "ligne",
        {"largeur_m": 1.2, "profondeur_m": 0.3, "hauteur_bourrelet_m": 0.6},
    )
    e.attributs = {**e.attributs, "trop_plein": None}
    modele_terrain.a_jour(session, scenario)
    m = e.modele_terrain
    # Même volume de terre, moitié moins large et deux fois plus haut (axe à 0,9 m).
    assert m.remblai_m3 == pytest.approx(m.deblai_m3, rel=0.05)
    assert _altitude_projetee(scenario, 0, -0.9) - (40 - 0.09) == pytest.approx(0.6, abs=0.05)


# --- Migration ------------------------------------------------------------------


def test_migration_des_baissieres_en_place():
    engine = create_engine("sqlite://")
    cfg = config_alembic()
    with engine.begin() as c:
        cfg.attributes["connection"] = c
        command.upgrade(cfg, "0019")
        c.execute(text("PRAGMA foreign_keys = OFF"))
        colonnes = {l[1]: l for l in c.execute(text("PRAGMA table_info(elements)"))}
        base = {
            "type_catalogue": "baissiere", "categorie_erp": "WRK", "primitive_geometrique": "ligne",
            "geometrie": "{}", "scenario_id": 1, "attributs": json.dumps({"largeur_m": 1, "sur_courbe_niveau": True}),
        }
        for nom, (_, _, type_, non_nul, defaut, cle) in colonnes.items():
            if non_nul and not cle and defaut is None and nom not in base:
                base[nom] = "[]" if type_ == "JSON" else 1
        requete = text(f"INSERT INTO elements ({', '.join(base)}) VALUES ({', '.join(':' + k for k in base)})")
        c.execute(requete, base)
        c.execute(requete, base)
        c.execute(
            text("INSERT INTO elements_supprimes (element_id, scenario_id, contenu, supprime_le) VALUES (9, 1, :c, '2026-01-01')"),
            {"c": json.dumps({"element": {"attributs": {"sur_courbe_niveau": False, "profondeur_m": 0.3}}})},
        )
        command.upgrade(cfg, "0020")
        attributs = [json.loads(a) for (a,) in c.execute(text("SELECT attributs FROM elements ORDER BY id"))]
        supprime = json.loads(c.execute(text("SELECT contenu FROM elements_supprimes")).scalar_one())
    assert attributs == [{"largeur_m": 1, "numero": 1}, {"largeur_m": 1, "numero": 2}]
    assert supprime["element"]["attributs"] == {"profondeur_m": 0.3}
