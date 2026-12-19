import { describe, expect, it } from 'vitest'

import {
  calculerEmprise,
  contourParcelle,
  dansEmprise,
  empriseVisible,
  pointsEmprise,
  TAILLE_GRILLE_DEFAUT,
} from './emprise'

describe('emprise', () => {
  it('sans parcelle : carré par défaut', () => {
    const contour = contourParcelle([[0, 0], [1, 1]])
    expect(contour).toBeNull()
    const emprise = calculerEmprise(contour)
    expect(emprise).toEqual({ minX: 0, maxX: TAILLE_GRILLE_DEFAUT, minY: 0, maxY: TAILLE_GRILLE_DEFAUT })
    expect(pointsEmprise(contour, emprise)).toHaveLength(4)
    expect(dansEmprise({ x: 3, y: 3 }, contour, emprise)).toBe(true)
    expect(dansEmprise({ x: -1, y: 3 }, contour, emprise)).toBe(false)
  })

  it('avec parcelle triangulaire : boîte englobante et appartenance au polygone', () => {
    const contour = contourParcelle([[0, 0], [10, 0], [0, 10]])
    const emprise = calculerEmprise(contour)
    expect(emprise).toEqual({ minX: 0, maxX: 10, minY: 0, maxY: 10 })
    expect(dansEmprise({ x: 2, y: 2 }, contour, emprise)).toBe(true)
    // Dans la boîte englobante mais hors du triangle.
    expect(dansEmprise({ x: 8, y: 8 }, contour, emprise)).toBe(false)
  })
})

describe('empriseVisible', () => {
  const grande = { minX: 0, maxX: 2000, minY: 0, maxY: 2000 }
  const camera = { panX: 0, panY: 0, zoom: 1, rotation: 0, plan: true }

  it('restreint la grille à la partie vue de l’emprise (élargie d’une cellule)', () => {
    const v = empriseVisible(grande, camera, 800, 600)
    expect(v).not.toBeNull()
    expect(v!.minX).toBe(0)
    expect(v!.minY).toBe(0)
    // Quelques dizaines de cellules à l'écran, loin des 2 000 de l'emprise.
    expect(v!.maxX).toBeLessThan(100)
    expect(v!.maxY).toBeLessThan(100)
  })

  it('renvoie null si le terrain est hors champ', () => {
    expect(empriseVisible(grande, { ...camera, panX: 1e6 }, 800, 600)).toBeNull()
  })
})
