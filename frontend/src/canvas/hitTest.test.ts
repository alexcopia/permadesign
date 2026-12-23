import { describe, expect, it } from 'vitest'

import type { ElementScenario, Geometrie } from '../api/client'
import {
  appliquerPoignee,
  areteSousCurseur,
  elementSousCurseur,
  geometrieTouchee,
  pointDansPolygone,
  poigneesPour,
  poigneeSousCurseur,
  type Projecteur,
} from './hitTest'

// Projecteur de test : 10 px par cellule, sans rotation.
const projeter: Projecteur = (p) => ({ x: p.x * 10, y: p.y * 10 })
const ecranDe = (x: number, y: number) => projeter({ x, y })

const CARRE: [number, number][] = [
  [0, 0],
  [4, 0],
  [4, 4],
  [0, 4],
]

describe('hitTest', () => {
  it('pointDansPolygone (règle pair-impair)', () => {
    expect(pointDansPolygone({ x: 2, y: 2 }, CARRE)).toBe(true)
    expect(pointDansPolygone({ x: 5, y: 2 }, CARRE)).toBe(false)
  })

  it('surfaces testées en monde, points et traits au seuil en pixels', () => {
    const cercle: Geometrie = { type: 'cercle', centre_x: 0, centre_y: 0, rayon: 2 }
    expect(geometrieTouchee(cercle, { x: 1.9, y: 0 }, ecranDe(1.9, 0), projeter)).toBe(true)
    expect(geometrieTouchee(cercle, { x: 2.1, y: 0 }, ecranDe(2.1, 0), projeter)).toBe(false)

    const ellipse: Geometrie = { type: 'ellipse', centre_x: 0, centre_y: 0, rayon_x: 3, rayon_y: 1, rotation: Math.PI / 2 }
    // Tournée de 90° : le grand axe est vertical.
    expect(geometrieTouchee(ellipse, { x: 0, y: 2.5 }, ecranDe(0, 2.5), projeter)).toBe(true)
    expect(geometrieTouchee(ellipse, { x: 2.5, y: 0 }, ecranDe(2.5, 0), projeter)).toBe(false)

    const point: Geometrie = { type: 'point', x: 5, y: 5 }
    expect(geometrieTouchee(point, { x: 0, y: 0 }, { x: 60, y: 50 }, projeter)).toBe(true) // 10 px
    expect(geometrieTouchee(point, { x: 0, y: 0 }, { x: 70, y: 50 }, projeter)).toBe(false) // 20 px

    const ligne: Geometrie = { type: 'ligne', points: [[0, 0], [10, 0]], mode: 'angulaire' }
    expect(geometrieTouchee(ligne, { x: 0, y: 0 }, { x: 50, y: 11 }, projeter)).toBe(true)
    expect(geometrieTouchee(ligne, { x: 0, y: 0 }, { x: 50, y: 14 }, projeter)).toBe(false)
    // Ligne à largeur réelle (demi-largeur 2 cellules) : touchée sur tout le ruban.
    expect(geometrieTouchee(ligne, { x: 5, y: 1.9 }, { x: 500, y: 500 }, projeter, 2)).toBe(true)
    expect(geometrieTouchee(ligne, { x: 5, y: 2.1 }, { x: 500, y: 500 }, projeter, 2)).toBe(false)
  })

  it('un point l’emporte sur la ligne qui passe dessus, pas sur une surface', () => {
    const el = (id: number, geometrie: Geometrie) => ({ id, geometrie }) as ElementScenario
    const source = el(1, { type: 'point', x: 1, y: 1 })
    const ruisseau = el(2, { type: 'ligne', points: [[1, 1], [9, 1]], mode: 'angulaire' })
    const mare = el(3, { type: 'polygone', points: CARRE, rayon_angles: 0 })
    const sous = (liste: ElementScenario[], x: number, y: number) =>
      elementSousCurseur(liste, { x, y }, ecranDe(x, y), projeter)?.id
    expect(sous([source, ruisseau], 1, 1)).toBe(1)
    expect(sous([source, ruisseau], 6, 1)).toBe(2)
    expect(sous([mare, ruisseau], 2, 1)).toBe(2)
    expect(sous([source, mare], 1, 1)).toBe(3)
  })

  it('elementSousCurseur renvoie l’élément du dessus (fin de liste)', () => {
    const el = (id: number): ElementScenario =>
      ({ id, geometrie: { type: 'polygone', points: CARRE, rayon_angles: 0 } }) as ElementScenario
    expect(elementSousCurseur([el(1), el(2)], { x: 1, y: 1 }, ecranDe(1, 1), projeter)?.id).toBe(2)
    expect(elementSousCurseur([el(1)], { x: 9, y: 9 }, ecranDe(9, 9), projeter)).toBeNull()
  })

  it('arête et poignée sous le curseur', () => {
    const poly: Geometrie = { type: 'polygone', points: CARRE, rayon_angles: 0 }
    expect(areteSousCurseur(poly, ecranDe(2, 0.5), projeter)).toBe(0) // arête [0,0]→[4,0]
    expect(areteSousCurseur(poly, ecranDe(0.5, 2), projeter)).toBe(3) // arête fermante
    expect(poigneeSousCurseur(poly, ecranDe(4, 4.5), projeter)).toEqual({ type: 'sommet', index: 2 })
    expect(poigneeSousCurseur(poly, ecranDe(2, 2), projeter)).toBeNull()
  })

  it('poignées d’ellipse et application', () => {
    const ellipse: Geometrie = { type: 'ellipse', centre_x: 0, centre_y: 0, rayon_x: 3, rayon_y: 1, rotation: 0 }
    expect(poigneesPour(ellipse).map((p) => p.position)).toEqual([
      { x: 3, y: 0 },
      { x: 0, y: 1 },
    ])
    const tournee = appliquerPoignee(ellipse, { type: 'rayon_x' }, { x: 0, y: 5 })
    expect(tournee).toMatchObject({ rayon_x: 5, rotation: expect.closeTo(Math.PI / 2, 3) })
    const cercle = appliquerPoignee({ type: 'cercle', centre_x: 0, centre_y: 0, rayon: 2 }, { type: 'rayon' }, { x: 0.01, y: 0 })
    expect(cercle).toMatchObject({ rayon: 0.15 }) // rayon minimal
  })
})
