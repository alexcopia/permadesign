import math

from app.services.terrains import gps_vers_grille


def test_gps_vers_grille_centre_sur_centroide():
    contour_gps = [
        (47.6866, -0.8724),
        (47.6866, -0.8720),
        (47.6870, -0.8720),
        (47.6870, -0.8724),
    ]
    lat0, lon0, contour = gps_vers_grille(contour_gps, 0.4)
    assert abs(lat0 - 47.6868) < 1e-6
    # Contour centré sur le centroïde : somme des x et des y ~ 0.
    assert abs(sum(p[0] for p in contour)) < 1e-6
    assert abs(sum(p[1] for p in contour)) < 1e-6


def test_gps_vers_grille_echelle_metrique():
    lat = 47.6866
    contour_gps = [(lat, -0.8724), (lat, -0.8714), (lat + 0.0005, -0.8719)]
    _, _, contour = gps_vers_grille(contour_gps, 0.4)
    largeur = max(p[0] for p in contour) - min(p[0] for p in contour)
    m_par_deg_lon = 111320.0 * math.cos(math.radians(lat))
    attendu = (0.001 * m_par_deg_lon) / 0.4
    assert abs(largeur - attendu) < 1.0
