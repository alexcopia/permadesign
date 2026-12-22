import { describe, expect, it } from 'vitest'

import type { Avancement } from '../api/client'
import { texteAvancement } from './avancement'

const dire = (a: Partial<Avancement>) =>
  texteAvancement({ etape: 'trace', fait: 0, total: null, surface_m2: null, ...a }, 'metrique').replace(/[\u00a0\u202f]/g, ' ')

describe('texte d’avancement', () => {
  it('compte les baissières tracées, sur la surface de la zone', () => {
    expect(dire({ fait: 143, surface_m2: 818_305 })).toBe('Tracé des baissières sur 82 ha… 143 tracées')
    expect(dire({ fait: 1, surface_m2: 24_600 })).toBe('Tracé des baissières sur 2,5 ha… 1 tracée')
    expect(dire({ surface_m2: 3_600 })).toBe('Tracé des baissières sur 3 600 m²… 0 tracée')
  })

  it('puis les ouvrages, dont le total est connu', () => {
    expect(dire({ etape: 'terrassement', fait: 210, total: 443, surface_m2: 818_305 })).toBe(
      'Calcul du terrassement sur 82 ha… 210 ouvrages sur 443',
    )
    expect(dire({ etape: 'terrassement', fait: 2, total: 5 })).toBe('Calcul du terrassement… 2 ouvrages sur 5')
  })

  it('reste vrai avant la première nouvelle du serveur', () => {
    expect(texteAvancement(null, 'metrique')).toBe('Calcul des baissières en cours…')
  })
})
