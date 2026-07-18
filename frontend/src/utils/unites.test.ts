import { describe, expect, it } from 'vitest'

import { formatterCellule, formatterLongueurM, formatterSurfaceM2, PREREGLAGES_CELLULE } from './unites'

describe("système d'unités (spec 12.9)", () => {
  it('affiche en métrique par défaut', () => {
    expect(formatterLongueurM(4, 'metrique')).toBe('4 m')
    expect(formatterSurfaceM2(25, 'metrique')).toBe('25 m²')
  })

  it("convertit à l'affichage en impérial (stockage inchangé)", () => {
    expect(formatterLongueurM(1, 'imperial')).toBe('3,28 ft')
    expect(formatterSurfaceM2(1, 'imperial')).toBe('10,8 ft²')
  })

  it('la taille de cellule est un préréglage, pas une conversion', () => {
    // 40 cm et 16 pouces sont deux valeurs légitimement différentes.
    expect(PREREGLAGES_CELLULE.metrique.valeur_m).toBe(0.4)
    expect(PREREGLAGES_CELLULE.imperial.valeur_m).toBeCloseTo(0.4064)
    expect(formatterCellule(0.4064, 'imperial')).toBe('16 in')
  })
})
