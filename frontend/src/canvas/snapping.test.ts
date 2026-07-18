import { describe, expect, it } from 'vitest'

import { accrocher, accrocherContours, accrocherGrille } from './snapping'

const ZONE: [number, number][] = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
]

describe('accrochage (spec 12.4)', () => {
  it('accroche à la grille au demi-pas', () => {
    expect(accrocherGrille({ x: 3.24, y: 7.76 })).toEqual({ x: 3, y: 8 })
    expect(accrocherGrille({ x: 3.26, y: 7.74 })).toEqual({ x: 3.5, y: 7.5 })
  })

  it('accroche aux sommets des zones en priorité', () => {
    const resultat = accrocherContours({ x: 10.2, y: 9.9 }, [ZONE])
    expect(resultat).toEqual({ x: 10, y: 10 })
  })

  it("accroche aux arêtes quand aucun sommet n'est proche", () => {
    const resultat = accrocherContours({ x: 5, y: 0.3 }, [ZONE])
    expect(resultat?.x).toBeCloseTo(5)
    expect(resultat?.y).toBeCloseTo(0)
  })

  it('hors seuil, retombe sur la grille ; Alt désactive tout', () => {
    expect(accrocher({ x: 5.1, y: 5.1 }, [ZONE], false)).toEqual({ x: 5, y: 5 })
    expect(accrocher({ x: 5.1, y: 5.1 }, [ZONE], true)).toEqual({ x: 5.1, y: 5.1 })
  })
})
