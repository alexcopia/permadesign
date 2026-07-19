import { describe, expect, it } from 'vitest'

import {
  cadrer,
  type Camera,
  DEMI_HAUTEUR_TUILE,
  DEMI_LARGEUR_TUILE,
  directionEcran,
  ecranVersMonde,
  mondeVersEcran,
  tournerAutourPoint,
  zoomerVersPoint,
} from './projection'

const CAMERA_REPOS: Camera = { panX: 0, panY: 0, zoom: 1, rotation: 0 }
// Pan, zoom et rotation tous différents de leur valeur au repos : c'est cet
// état qui révèle une projection inverse incorrecte, pas la caméra à l'origine.
const CAMERA_NON_TRIVIALE: Camera = { panX: 137.5, panY: -42.25, zoom: 2.3, rotation: 0.6 }

const POINTS = [
  { x: 0, y: 0 },
  { x: 4, y: 3 },
  { x: -7.5, y: 12.25 },
  { x: 100, y: -0.001 },
]

describe('projection isométrique', () => {
  it.each(POINTS)('aller-retour exact avec la caméra au repos (%o)', (point) => {
    const retour = ecranVersMonde(mondeVersEcran(point, CAMERA_REPOS), CAMERA_REPOS)
    expect(retour.x).toBeCloseTo(point.x, 9)
    expect(retour.y).toBeCloseTo(point.y, 9)
  })

  it.each(POINTS)('aller-retour exact avec pan et zoom non triviaux (%o)', (point) => {
    const retour = ecranVersMonde(
      mondeVersEcran(point, CAMERA_NON_TRIVIALE),
      CAMERA_NON_TRIVIALE,
    )
    expect(retour.x).toBeCloseTo(point.x, 9)
    expect(retour.y).toBeCloseTo(point.y, 9)
  })

  it('retour écran → monde → écran avec caméra non triviale', () => {
    const ecran = { x: 312.7, y: 189.4 }
    const rejoue = mondeVersEcran(ecranVersMonde(ecran, CAMERA_NON_TRIVIALE), CAMERA_NON_TRIVIALE)
    expect(rejoue.x).toBeCloseTo(ecran.x, 9)
    expect(rejoue.y).toBeCloseTo(ecran.y, 9)
  })

  it('le zoom vers un point garde fixe le point du monde sous le curseur', () => {
    const curseur = { x: 250, y: 140 }
    const mondeAvant = ecranVersMonde(curseur, CAMERA_NON_TRIVIALE)
    const apresZoom = zoomerVersPoint(CAMERA_NON_TRIVIALE, curseur, 1.4)
    const mondeApres = ecranVersMonde(curseur, apresZoom)
    expect(mondeApres.x).toBeCloseTo(mondeAvant.x, 9)
    expect(mondeApres.y).toBeCloseTo(mondeAvant.y, 9)
    expect(apresZoom.rotation).toBe(CAMERA_NON_TRIVIALE.rotation)
  })

  it("la rotation autour d'un pivot garde fixe le point du monde sous le pivot", () => {
    const pivot = { x: 320, y: 210 }
    const mondeAvant = ecranVersMonde(pivot, CAMERA_NON_TRIVIALE)
    const apresRotation = tournerAutourPoint(CAMERA_NON_TRIVIALE, pivot, -0.8)
    const mondeApres = ecranVersMonde(pivot, apresRotation)
    expect(apresRotation.rotation).toBeCloseTo(CAMERA_NON_TRIVIALE.rotation - 0.8, 9)
    expect(mondeApres.x).toBeCloseTo(mondeAvant.x, 9)
    expect(mondeApres.y).toBeCloseTo(mondeAvant.y, 9)
    // Un point éloigné du pivot, lui, a bien bougé à l'écran.
    const loin = mondeVersEcran({ x: mondeAvant.x + 5, y: mondeAvant.y }, CAMERA_NON_TRIVIALE)
    const loinApres = mondeVersEcran({ x: mondeAvant.x + 5, y: mondeAvant.y }, apresRotation)
    expect(Math.hypot(loinApres.x - loin.x, loinApres.y - loin.y)).toBeGreaterThan(1)
  })

  it('cadre une emprise au centre du viewport sans la déborder', () => {
    const largeur = 800
    const hauteur = 600
    const parcelle = [
      { x: -3, y: -3 },
      { x: 26, y: -2 },
      { x: 28, y: 11 },
      { x: 16, y: 24 },
      { x: -4, y: 19 },
    ]
    const cam = cadrer(parcelle, largeur, hauteur)
    const ecran = parcelle.map((p) => mondeVersEcran(p, cam))
    // Tous les sommets restent dans le viewport.
    for (const p of ecran) {
      expect(p.x).toBeGreaterThanOrEqual(0)
      expect(p.x).toBeLessThanOrEqual(largeur)
      expect(p.y).toBeGreaterThanOrEqual(0)
      expect(p.y).toBeLessThanOrEqual(hauteur)
    }
    // Le centre de l'emprise projetée tombe au centre du viewport.
    const xs = ecran.map((p) => p.x)
    const ys = ecran.map((p) => p.y)
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(largeur / 2, 6)
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(hauteur / 2, 6)
  })

  it('la direction du nord à l’écran est cohérente et suit rotation/zoom', () => {
    const nord = { x: 0, y: -1 } // convention : nord = -y en coordonnées du monde
    const angle = (cam: Camera) => {
      const d = directionEcran(nord, cam)
      return Math.atan2(d.y, d.x)
    }
    const a0 = angle(CAMERA_REPOS)
    // Vue au repos : (0,-1) projeté en iso donne (DEMI_LARGEUR, -DEMI_HAUTEUR).
    expect(a0).toBeCloseTo(Math.atan2(-DEMI_HAUTEUR_TUILE, DEMI_LARGEUR_TUILE), 6)
    // Indépendant du zoom (même angle).
    expect(angle({ ...CAMERA_REPOS, zoom: 3 })).toBeCloseTo(a0, 6)
    // La rotation de la vue change la direction affichée du nord.
    expect(Math.abs(angle({ ...CAMERA_REPOS, rotation: 0.5 }) - a0)).toBeGreaterThan(0.1)
  })
})
