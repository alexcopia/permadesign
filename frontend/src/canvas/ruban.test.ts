import { describe, expect, it } from 'vitest'

import { demiLargeurCellules, distancePolyligne, largeurReelleM, rubanMonde } from './ruban'

describe('ruban à largeur réelle', () => {
  it('lit la largeur réelle et la convertit en demi-largeur de cellules', () => {
    expect(largeurReelleM({ largeur_m: 0.8 })).toBe(0.8)
    expect(largeurReelleM({ largeur_m: 0 })).toBeNull()
    expect(largeurReelleM({})).toBeNull()
    expect(largeurReelleM(null)).toBeNull()
    // Fossé de 0,8 m sur des cellules de 0,4 m : 2 cellules, demi-largeur 1.
    expect(demiLargeurCellules({ largeur_m: 0.8 }, 0.4)).toBeCloseTo(1)
    expect(demiLargeurCellules({ largeur_m: 0.8 }, undefined)).toBeNull()
  })

  it('segment droit : rectangle de la largeur voulue', () => {
    const r = rubanMonde([[0, 0], [10, 0]], 1)
    expect(r).toHaveLength(4)
    expect(r.map((p) => [p.x, p.y])).toEqual([[0, 1], [10, 1], [10, -1], [0, -1]])
  })

  it('angle droit : joint en onglet à distance d des deux bords', () => {
    const r = rubanMonde([[0, 0], [10, 0], [10, 10]], 1)
    // Sommet intérieur gauche (côté intérieur du virage).
    expect(r[1].x).toBeCloseTo(9)
    expect(r[1].y).toBeCloseTo(1)
    // Sommet extérieur, à droite.
    expect(r[4].x).toBeCloseTo(11)
    expect(r[4].y).toBeCloseTo(-1)
  })

  it('angle très aigu : onglet borné', () => {
    const r = rubanMonde([[0, 0], [10, 0], [0, 0.1]], 1)
    // Points du joint (sommet 10,0) : gauche r[1], droite r[4].
    for (const p of [r[1], r[4]]) expect(Math.hypot(p.x - 10, p.y)).toBeLessThanOrEqual(3 + 1e-6)
  })

  it('ignore les points doublés et les lignes dégénérées', () => {
    expect(rubanMonde([[0, 0], [0, 0], [5, 0]], 1)).toHaveLength(4)
    expect(rubanMonde([[1, 1]], 1)).toEqual([])
  })

  it('distance d’un point à la polyligne', () => {
    expect(distancePolyligne({ x: 5, y: 2 }, [[0, 0], [10, 0]])).toBeCloseTo(2)
    expect(distancePolyligne({ x: -3, y: 4 }, [[0, 0], [10, 0]])).toBeCloseTo(5)
  })
})
