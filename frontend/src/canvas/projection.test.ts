import { describe, expect, it } from 'vitest'

import {
  type Camera,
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
})
