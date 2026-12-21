import { describe, expect, it } from 'vitest'

import { barreEchelle } from './echelle'

describe('barreEchelle', () => {
  it('choisit la plus grande longueur ronde qui tient', () => {
    // 30 px/m, 120 px max → 4 m max → 2 m (60 px).
    expect(barreEchelle(30, 'metrique')).toEqual({ largeurPx: 60, longueurM: 2, libelle: '2 m' })
    // 1 px/m → 120 m max → 100 m.
    expect(barreEchelle(1, 'metrique')?.libelle).toBe('100 m')
    // Petites et grandes longueurs : cm et km.
    expect(barreEchelle(500, 'metrique')?.libelle).toBe('20 cm')
    expect(barreEchelle(0.05, 'metrique')?.libelle).toBe('2 km')
  })

  it('en impérial : pieds, ou pouces pour les petites longueurs', () => {
    const b = barreEchelle(10, 'imperial')!
    expect(b.libelle).toBe('20 ft')
    expect(b.largeurPx).toBeCloseTo(20 * 0.3048 * 10)
    expect(barreEchelle(2000, 'imperial')?.libelle).toBe('2 in')
  })

  it('rien pour une échelle invalide', () => {
    expect(barreEchelle(0, 'metrique')).toBeNull()
    expect(barreEchelle(Infinity, 'metrique')).toBeNull()
  })
})
