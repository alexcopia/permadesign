import { describe, expect, it } from 'vitest'

import {
  airePolygone,
  contourPolygoneArrondi,
  formatterMesure,
  longueurPolyligne,
  mesureGeometrie,
  pointReference,
  translater,
} from './geometrieUtils'
import { geometrieTouchee } from './hitTest'

const TRIANGLE: [number, number][] = [
  [0, 0],
  [4, 0],
  [2, 3],
]

describe('contourPolygoneArrondi', () => {
  it('rend les sommets inchangés quand le rayon est nul', () => {
    expect(contourPolygoneArrondi(TRIANGLE, 0)).toEqual([
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 2, y: 3 },
    ])
  })

  it('remplace chaque angle par une courbe échantillonnée', () => {
    const contour = contourPolygoneArrondi(TRIANGLE, 0.8, 6)
    expect(contour.length).toBe(TRIANGLE.length * 7)
    for (const p of contour) {
      expect(Number.isFinite(p.x)).toBe(true)
      expect(Number.isFinite(p.y)).toBe(true)
    }
    // Le contour arrondi ne passe plus par les sommets d'origine.
    for (const [sx, sy] of TRIANGLE) {
      for (const p of contour) {
        expect(Math.hypot(p.x - sx, p.y - sy)).toBeGreaterThan(0.01)
      }
    }
  })

  it('borne le rayon à la moitié des arêtes adjacentes', () => {
    // Rayon énorme : les tangentes doivent rester aux milieux des arêtes,
    // sans produire de points aberrants hors du triangle.
    const contour = contourPolygoneArrondi(TRIANGLE, 100, 4)
    for (const p of contour) {
      expect(p.x).toBeGreaterThanOrEqual(0)
      expect(p.x).toBeLessThanOrEqual(4)
      expect(p.y).toBeGreaterThanOrEqual(0)
      expect(p.y).toBeLessThanOrEqual(3)
    }
  })
})

describe('mesures', () => {
  it("longueur cumulée d'une polyligne", () => {
    expect(longueurPolyligne([[0, 0], [3, 4], [3, 10]])).toBeCloseTo(11, 9)
  })

  it('aire du triangle par la formule du lacet', () => {
    expect(airePolygone([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 2, y: 3 }])).toBeCloseTo(6, 9)
  })

  it('mesures par géométrie : cercle, ellipse, ligne, point', () => {
    expect(mesureGeometrie({ type: 'cercle', centre_x: 0, centre_y: 0, rayon: 2 })).toEqual({
      type: 'aire',
      valeur: Math.PI * 4,
    })
    expect(
      mesureGeometrie({
        type: 'ellipse', centre_x: 0, centre_y: 0, rayon_x: 3, rayon_y: 1.5, rotation: 0.4,
      })?.valeur,
    ).toBeCloseTo(Math.PI * 4.5, 9)
    expect(
      mesureGeometrie({ type: 'ligne', points: [[0, 0], [0, 5]], mode: 'angulaire' }),
    ).toEqual({
      type: 'longueur',
      valeur: 5,
    })
    expect(mesureGeometrie({ type: 'point', x: 1, y: 1 })).toBeNull()
  })

  it("l'arrondi des angles réduit l'aire du polygone", () => {
    const vif = mesureGeometrie({ type: 'polygone', points: TRIANGLE, rayon_angles: 0 })!
    const arrondi = mesureGeometrie({ type: 'polygone', points: TRIANGLE, rayon_angles: 0.8 })!
    expect(vif.valeur).toBeCloseTo(6, 6)
    expect(arrondi.valeur).toBeLessThan(vif.valeur)
    expect(arrondi.valeur).toBeGreaterThan(4)
  })

  it('formate en unités réelles selon la taille de cellule', () => {
    // 25 unités² × (0,4 m)² = 4 m² ; 10 unités × 0,4 m = 4 m
    expect(formatterMesure({ type: 'aire', valeur: 25 }, 0.4)).toBe('4 m²')
    expect(formatterMesure({ type: 'longueur', valeur: 10 }, 0.4)).toBe('4 m')
  })
})

describe('contourMonde', () => {
  it('cercle échantillonné à rayon constant, point et ligne', async () => {
    const { contourMonde } = await import('./geometrieUtils')
    const cercle = contourMonde({ type: 'cercle', centre_x: 1, centre_y: 1, rayon: 2 })
    expect(cercle).toHaveLength(40)
    for (const p of cercle) expect(Math.hypot(p.x - 1, p.y - 1)).toBeCloseTo(2, 9)
    expect(contourMonde({ type: 'point', x: 3, y: 4 })).toEqual([{ x: 3, y: 4 }])
    const courbe = contourMonde({ type: 'ligne', points: [[0, 0], [5, 5], [10, 0]], mode: 'courbe' })
    expect(courbe.length).toBeGreaterThan(3)
  })

  it('ellipse tournée : demi-grand axe suivant la rotation', async () => {
    const { contourMonde } = await import('./geometrieUtils')
    const pts = contourMonde({ type: 'ellipse', centre_x: 0, centre_y: 0, rayon_x: 3, rayon_y: 1, rotation: Math.PI / 2 })
    expect(pts[0].x).toBeCloseTo(0, 9)
    expect(pts[0].y).toBeCloseTo(3, 9)
  })
})

describe('zone trouée', () => {
  const carre = (x: number, y: number, c: number): [number, number][] => [
    [x, y],
    [x + c, y],
    [x + c, y + c],
    [x, y + c],
  ]
  const zone = { type: 'polygone' as const, points: carre(0, 0, 10), trous: [carre(3, 3, 5)], rayon_angles: 0 }

  it('le trou ne compte pas dans la surface', () => {
    expect(mesureGeometrie(zone)).toEqual({ type: 'aire', valeur: 75 })
  })

  it('le trou suit le déplacement', () => {
    expect(translater(zone, 2, 1)).toMatchObject({ points: carre(2, 1, 10), trous: [carre(5, 4, 5)] })
  })

  it('le repère (étiquette, flux) reste sur la zone', () => {
    expect(pointReference(zone)).toEqual({ x: 1.5, y: 5 })
    expect(pointReference({ ...zone, trous: [carre(1, 1, 2)] })).toEqual({ x: 5, y: 5 })
  })

  it('un clic dans le trou ne touche pas la zone', () => {
    const touchee = (x: number, y: number) => geometrieTouchee(zone, { x, y }, { x, y }, (p) => p)
    expect(touchee(5, 5)).toBe(false)
    expect(touchee(1, 5)).toBe(true)
  })
})
