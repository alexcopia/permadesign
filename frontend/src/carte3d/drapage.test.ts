import { describe, expect, it } from 'vitest'

import type { ReliefTerrain } from '../api/client'
import { draperRuban, draperSurface } from './drapage'
import type { RepereScene } from './relief'

// Relief en pente vers l'est : altitude = 10 + est (MNT 21 × 21 au pas de 1 m,
// coin nord-ouest en est 0, nord 20).
function pente(): ReliefTerrain {
  const n = 21
  const altitudes = new Float32Array(n * n)
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) altitudes[i * n + j] = 10 + j
  return {
    mnt: {
      terrain_id: 1,
      source: 'mock',
      pas_m: 1,
      origine_est_m: 0,
      origine_nord_m: 20,
      nb_colonnes: n,
      nb_lignes: n,
      alt_min: 10,
      alt_max: 30,
      importe_le: '2026-12-11T00:00:00Z',
    },
    altitudes,
  }
}

// Cellules de 1 m : grille (x, y) = (est x, nord −y).
const RS: RepereScene = { repere: { taille_cellule_m: 1, rotation_deg: 0 }, altitudeReference: 10, exageration: 1 }

const sommets = (p: Float32Array) => Array.from({ length: p.length / 3 }, (_, k) => [p[3 * k], p[3 * k + 1], p[3 * k + 2]])

describe('drapage', () => {
  const carre = [
    { x: 2, y: -18 },
    { x: 10, y: -18 },
    { x: 10, y: -10 },
    { x: 2, y: -10 },
  ]

  it('surface sans relief : deux triangles plats à l’altitude de référence', () => {
    const p = draperSurface(carre, null, RS, 0.03)
    expect(p.length).toBe(2 * 3 * 3)
    for (const [, y] of sommets(p)) expect(y).toBeCloseTo(0.03)
  })

  it('surface sur relief : subdivisée et posée sur la pente', () => {
    const p = draperSurface(carre, pente(), RS, 0.03, 1)
    expect(p.length / 9).toBeGreaterThan(2)
    // Chaque sommet suit le relief : y = altitude(est) − 10 + décalage = est + 0,03.
    for (const [x, y] of sommets(p)) expect(y).toBeCloseTo(x + 0.03, 4)
  })

  it('surface trouée : rien dans le trou', () => {
    const trou = [
      { x: 4, y: -16 },
      { x: 8, y: -16 },
      { x: 8, y: -12 },
      { x: 4, y: -12 },
    ]
    const s = sommets(draperSurface(carre, null, RS, 0, 0.5, [trou]))
    let aire = 0
    for (let i = 0; i < s.length; i += 3) {
      const [a, b, c] = [s[i], s[i + 1], s[i + 2]]
      aire += Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / 2
    }
    expect(aire).toBeCloseTo(64 - 16)
  })

  it('ruban : largeur réelle et drapé le long de la ligne', () => {
    const p = draperRuban(
      [
        [2, -10],
        [12, -10],
      ],
      1, // demi-largeur 1 cellule = 1 m
      pente(),
      RS,
      0.04,
      1,
    )
    const pts = sommets(p)
    expect(pts.length).toBe(10 * 6) // 10 m densifiés au pas de 1 m
    const z = pts.map(([, , z]) => z)
    expect(Math.max(...z) - Math.min(...z)).toBeCloseTo(2) // 2 m de large
    for (const [x, y] of pts) expect(y).toBeCloseTo(x + 0.04, 4)
  })
})
