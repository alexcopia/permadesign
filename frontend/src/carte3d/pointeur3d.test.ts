import { PerspectiveCamera } from 'three'
import { describe, expect, it } from 'vitest'

import type { ReliefTerrain } from '../api/client'
import { ecranVersSol, projecteur3D, rayonSurRelief } from './pointeur3d'
import type { RepereScene } from './relief'

// Relief en pente vers l'est : altitude = 10 + est/2 (MNT 41 × 41 au pas de
// 1 m, coin nord-ouest en est 0, nord 40).
function pente(): ReliefTerrain {
  const n = 41
  const altitudes = new Float32Array(n * n)
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) altitudes[i * n + j] = 10 + j / 2
  return {
    mnt: {
      terrain_id: 1,
      source: 'mock',
      pas_m: 1,
      origine_est_m: 0,
      origine_nord_m: 40,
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

describe('pointeur 3D', () => {
  it('rayon vertical : posé sur le relief', () => {
    const p = rayonSurRelief({ x: 12, y: 100, z: -20 }, { x: 0, y: -1, z: 0 }, pente(), RS)!
    expect(p.x).toBeCloseTo(12)
    expect(p.y).toBeCloseTo(6, 3) // (10 + 12/2) − 10
  })

  it('rayon oblique : premier contact avec la pente', () => {
    const d = { x: 1 / Math.SQRT2, y: -1 / Math.SQRT2, z: 0 }
    const p = rayonSurRelief({ x: 0, y: 20, z: -20 }, d, pente(), RS)!
    // y = 20 − x et y = x/2 → x = 40/3.
    expect(p.x).toBeCloseTo(40 / 3, 3)
    expect(p.y).toBeCloseTo(20 / 3, 3)
  })

  it('sans relief : plan de référence ; rayon vers le ciel : rien', () => {
    expect(rayonSurRelief({ x: 3, y: 5, z: 4 }, { x: 0, y: -1, z: 0 }, null, RS)).toEqual({ x: 3, y: 0, z: 4 })
    expect(rayonSurRelief({ x: 3, y: 5, z: 4 }, { x: 0, y: 1, z: 0 }, null, RS)).toBeNull()
  })

  it('écran → sol → écran : aller-retour cohérent', () => {
    const camera = new PerspectiveCamera(40, 2, 0.1, 1000)
    camera.position.set(20, 40, 10)
    camera.lookAt(20, 5, -20)
    camera.updateMatrixWorld()
    const taille = { largeur: 800, hauteur: 400 }
    const relief = pente()
    const sol = ecranVersSol(camera, { x: 420, y: 230 }, taille, relief, RS)!
    const retour = projecteur3D(camera, taille, relief, RS)(sol.monde)
    expect(retour.x).toBeCloseTo(420, 1)
    expect(retour.y).toBeCloseTo(230, 1)
  })
})
