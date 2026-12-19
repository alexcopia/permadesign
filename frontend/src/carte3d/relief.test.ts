import { describe, expect, it } from 'vitest'

import type { ReliefTerrain } from '../api/client'
import {
  altitudeGrille,
  altitudeLocale,
  deltaPatch,
  draperPolyligne,
  grilleVersScene,
  maillagePlat,
  maillageRelief,
  reliefProjete,
  type RepereScene,
  sceneVersGrille,
} from './relief'

// MNT 3 × 3 au pas de 1 m, coin nord-ouest en (est 0, nord 2) ; altitude = 10 + est.
function relief(nl = 3, nc = 3, pas = 1): ReliefTerrain {
  const altitudes = new Float32Array(nl * nc)
  for (let i = 0; i < nl; i++) for (let j = 0; j < nc; j++) altitudes[i * nc + j] = 10 + j * pas
  return {
    mnt: {
      terrain_id: 1,
      source: 'mock',
      pas_m: pas,
      origine_est_m: 0,
      origine_nord_m: (nl - 1) * pas,
      nb_colonnes: nc,
      nb_lignes: nl,
      alt_min: 10,
      alt_max: 10 + (nc - 1) * pas,
      importe_le: '2026-12-11T00:00:00Z',
    },
    altitudes,
  }
}

const RS: RepereScene = { repere: { taille_cellule_m: 0.5, rotation_deg: 0 }, altitudeReference: 10, exageration: 1 }

describe('relief', () => {
  it('altitude bilinéaire, bornée à l’emprise', () => {
    const r = relief()
    expect(altitudeLocale(r, { est: 1.5, nord: 1 })).toBeCloseTo(11.5, 6)
    expect(altitudeLocale(r, { est: 99, nord: 1 })).toBeCloseTo(12, 6)
    expect(altitudeLocale(r, { est: -5, nord: -5 })).toBeCloseTo(10, 6)
  })

  it('grille → scène : est → +X, nord → −Z, altitude relative et exagérée', () => {
    const r = relief()
    // Grille (2, −2) au pas de 0,5 m = (est 1, nord 1).
    const s = grilleVersScene({ x: 2, y: -2 }, r, { ...RS, exageration: 2 }, 0.1)
    expect(s.x).toBeCloseTo(1, 9)
    expect(s.z).toBeCloseTo(-1, 9)
    expect(s.y).toBeCloseTo((11 - 10) * 2 + 0.1, 6)
    const g = sceneVersGrille(s.x, s.z, RS)
    expect(g.x).toBeCloseTo(2, 9)
    expect(g.y).toBeCloseTo(-2, 9)
    expect(altitudeGrille(null, RS.repere, { x: 0, y: 0 })).toBeNull()
  })

  it('translation d’ensemble : grille → scène décalée, et retour', () => {
    const rs = { ...RS, translation: { est: 3, nord: -1 } }
    const s = grilleVersScene({ x: 2, y: -2 }, null, rs)
    expect(s.x).toBeCloseTo(1 + 3, 9)
    expect(s.z).toBeCloseTo(-(1 - 1), 9)
    const g = sceneVersGrille(s.x, s.z, rs)
    expect(g.x).toBeCloseTo(2, 9)
    expect(g.y).toBeCloseTo(-2, 9)
  })

  it('maillage : un nœud par point du MNT, normales vers le haut sur un plan', () => {
    const plat = relief()
    plat.altitudes.fill(10)
    const geo = maillageRelief(plat, RS)
    expect(geo.getAttribute('position').count).toBe(9)
    expect(geo.getIndex()!.count).toBe(2 * 2 * 6)
    const n = geo.getAttribute('normal')
    for (let k = 0; k < n.count; k++) expect(n.getY(k)).toBeCloseTo(1, 6)
  })

  it('maillage décimé au-delà du côté maximal, bords conservés', () => {
    const geo = maillageRelief(relief(11, 11), RS, undefined, 4)
    // Pas d'indice 3 : lignes 0, 3, 6, 9, 10 → 5 × 5 nœuds.
    expect(geo.getAttribute('position').count).toBe(25)
    const bbox = geo.boundingBox!
    expect(bbox.min.x).toBeCloseTo(0, 9)
    expect(bbox.max.x).toBeCloseTo(10, 9)
  })

  it('masque évalué en coordonnées de grille', () => {
    const geo = maillageRelief(relief(), RS, (g) => (g.x < 1 ? 1 : 0))
    const m = geo.getAttribute('masque')
    // Colonne 0 (est 0 → x 0) dans le masque, colonnes 1-2 (x 2, 4) dehors.
    expect([m.getX(0), m.getX(1), m.getX(2)]).toEqual([1, 0, 0])
  })

  it('sol plat sans relief : à l’altitude de référence', () => {
    const geo = maillagePlat({ estMin: 0, estMax: 4, nordMin: 0, nordMax: 2 }, RS)
    expect(geo.boundingBox!.max.y).toBe(0)
    expect(geo.boundingBox!.min.z).toBeCloseTo(-2, 9)
  })

  it('sol plat d’une très grande emprise : nombre de nœuds plafonné', () => {
    const geo = maillagePlat({ estMin: 0, estMax: 30000, nordMin: 0, nordMax: 13000 }, RS, undefined, 0.5, 64)
    expect(geo.getAttribute('position').count).toBeLessThanOrEqual(64 * 64)
    expect(geo.boundingBox!.max.x).toBeCloseTo(30000, 3)
  })
})

describe('draperPolyligne', () => {
  it('densifie au pas du relief, ferme le contour et suit l’altitude', () => {
    const r = relief()
    // Segment de 4 cellules × 0,5 m = 2 m → 4 sous-segments au pas de 0,5 m.
    const pts = draperPolyligne([{ x: 0, y: 0 }, { x: 4, y: 0 }], r, RS, false, 0.5, 0)
    expect(pts).toHaveLength(5)
    expect(pts[4].x).toBeCloseTo(2, 9)
    expect(pts[4].y).toBeCloseTo(2, 6) // altitude 12 − référence 10
    const ferme = draperPolyligne([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: -2 }], null, RS, true)
    expect(ferme).toHaveLength(4)
    expect(ferme[3]).toEqual(ferme[0])
  })
})

describe('reliefProjete', () => {
  const relief = {
    mnt: {
      source: 'mock',
      pas_m: 1,
      origine_est_m: 0,
      origine_nord_m: 4,
      nb_colonnes: 5,
      nb_lignes: 5,
      alt_min: 40,
      alt_max: 40,
      importe_le: '2026-01-01T00:00:00Z',
    },
    altitudes: new Float32Array(25).fill(40),
  } as unknown as ReliefTerrain

  it('ajoute les Δz des patchs aux nœuds couverts, sans toucher au relief initial', () => {
    // Patch 3 × 3 au pas de 0,5 m, centré sur (est 2, nord 2), creusé de 1 m.
    const patch = {
      pas_m: 0.5,
      origine_est_m: 1.5,
      origine_nord_m: 2.5,
      nb_colonnes: 3,
      nb_lignes: 3,
      deltas: new Float32Array(9).fill(-1),
    }
    const { relief: projete, deltas } = reliefProjete(relief, [patch, patch])
    const centre = 2 * 5 + 2 // ligne 2 (nord 2), colonne 2 (est 2)
    expect(projete.altitudes[centre]).toBeCloseTo(38)
    expect(deltas[centre]).toBeCloseTo(-2)
    expect(projete.altitudes[0]).toBe(40) // hors patch
    expect(relief.altitudes[centre]).toBe(40) // relief initial intact
    expect(projete.mnt.alt_min).toBeCloseTo(38)
    expect(deltaPatch(patch, 10, 10)).toBe(0)
  })
})
