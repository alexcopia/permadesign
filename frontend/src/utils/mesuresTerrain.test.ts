import { describe, expect, it } from 'vitest'

import type { Mnt, ReliefTerrain } from '../api/client'
import {
  aire,
  contourLocal,
  libelleDirection,
  lireRelief,
  longueurRonde,
  perimetre,
  pointDansPolygone,
} from './mesuresTerrain'

const carre = [
  { est: 0, nord: 0 },
  { est: 20, nord: 0 },
  { est: 20, nord: 10 },
  { est: 0, nord: 10 },
]

// Relief au pas de 1 m, sur [-10, 30] × [-10, 20], défini par z(est, nord).
function relief(z: (est: number, nord: number) => number): ReliefTerrain {
  const nc = 41
  const nl = 31
  const altitudes = new Float32Array(nc * nl)
  for (let i = 0; i < nl; i++) for (let j = 0; j < nc; j++) altitudes[i * nc + j] = z(-10 + j, 20 - i)
  const mnt = {
    pas_m: 1,
    origine_est_m: -10,
    origine_nord_m: 20,
    nb_colonnes: nc,
    nb_lignes: nl,
  } as Mnt
  return { mnt, altitudes }
}

describe('mesures du terrain', () => {
  it('surface et périmètre de la parcelle', () => {
    expect(aire(carre)).toBeCloseTo(200)
    expect(perimetre(carre)).toBeCloseTo(60)
  })

  it('contour de grille → mètres (cellule, rotation)', () => {
    const c = contourLocal({
      contour: [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
      ],
      taille_cellule_m: 0.5,
      rotation_deg: 30,
    })!
    expect(aire(c)).toBeCloseTo(25)
    expect(contourLocal({ contour: null, taille_cellule_m: 1, rotation_deg: 0 })).toBeNull()
  })

  it('point dans le polygone', () => {
    expect(pointDansPolygone({ est: 5, nord: 5 }, carre)).toBe(true)
    expect(pointDansPolygone({ est: 25, nord: 5 }, carre)).toBe(false)
  })

  it('pente et exposition : terrain descendant vers le sud-est', () => {
    // Monte vers le nord-ouest de 10 % dans chaque direction.
    const r = lireRelief(
      relief((e, n) => 100 - 0.1 * e + 0.1 * n),
      carre,
    )!
    expect(r.penteMoyennePct).toBeCloseTo(14.14, 1)
    expect(libelleDirection(r.expositionDeg!)).toBe('sud-est')
    // Seuls les nœuds de la parcelle comptent (le MNT couvre 95 → 105 m).
    expect(r.altMin).toBeGreaterThanOrEqual(97.99)
    expect(r.altMax).toBeLessThanOrEqual(101.01)
    expect(r.altMax - r.altMin).toBeGreaterThan(2.5)
  })

  it('terrain plat : pas d’exposition', () => {
    const r = lireRelief(
      relief(() => 50),
      null,
    )!
    expect(r.penteMoyennePct).toBe(0)
    expect(r.expositionDeg).toBeNull()
  })

  it('libellés et longueurs rondes', () => {
    expect(libelleDirection(0)).toBe('nord')
    expect(libelleDirection(350)).toBe('nord')
    expect(libelleDirection(225)).toBe('sud-ouest')
    expect(longueurRonde(37)).toBe(20)
    expect(longueurRonde(8)).toBe(5)
    expect(longueurRonde(1)).toBe(1)
  })
})
