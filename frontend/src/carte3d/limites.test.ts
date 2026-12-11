import { describe, expect, it } from 'vitest'

import { deplacerSommet, insererMilieu, memesLimites, milieux, supprimerSommet, surfaceM2 } from './limites'

const CARRE = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
]

describe('limites du terrain', () => {
  it('insère au milieu d’une arête, y compris la dernière (fermeture)', () => {
    const { sommets, indice } = insererMilieu(CARRE, 3)
    expect(indice).toBe(4)
    expect(sommets[4]).toEqual({ x: 0, y: 5 })
    expect(sommets).toHaveLength(5)
    expect(milieux(CARRE)[0]).toEqual({ x: 5, y: 0 })
  })

  it('suppression refusée sous trois sommets', () => {
    const triangle = supprimerSommet(CARRE, 0)!
    expect(triangle).toHaveLength(3)
    expect(supprimerSommet(triangle, 0)).toBeNull()
  })

  it('surface en m² selon la taille de cellule', () => {
    expect(surfaceM2(CARRE, 0.5)).toBeCloseTo(25, 9)
    expect(surfaceM2(deplacerSommet(CARRE, 2, { x: 10, y: 0 }), 1)).toBeCloseTo(50, 9) // triangle
  })

  it('comparaison d’états (détection de modifications)', () => {
    const t = { est: 0, nord: 0 }
    expect(memesLimites({ sommets: CARRE, translation: t }, { sommets: [...CARRE], translation: { ...t } })).toBe(true)
    expect(memesLimites({ sommets: CARRE, translation: t }, { sommets: CARRE, translation: { est: 1, nord: 0 } })).toBe(false)
  })
})
