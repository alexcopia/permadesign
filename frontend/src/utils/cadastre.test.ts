import { describe, expect, it } from 'vitest'

import { abordsDuTerrain, demandeCadastre, demandePourVue, elargir, urlCadastre } from './cadastre'

const abords = { estMin: -500, estMax: 500, nordMin: -500, nordMax: 500 }
const vue = { estMin: -50, estMax: 50, nordMin: -40, nordMax: 40 }

describe('calque du cadastre', () => {
  it('demande l’emprise en latitude puis longitude, aux proportions du terrain', () => {
    const d = demandeCadastre({ estMin: 0, estMax: 200, nordMin: -100, nordMax: 0 }, 10, 1000)
    expect([d.largeur, d.hauteur]).toEqual([1000, 500])
    const p = new URL(urlCadastre(d, { ancrage_lat: 47, ancrage_lon: 2 })).searchParams
    const [sud, ouest, nord, est] = p.get('BBOX')!.split(',').map(Number)
    expect([nord, ouest]).toEqual([47, 2])
    expect(sud).toBeLessThan(nord)
    expect(est).toBeGreaterThan(ouest)
    // Mêmes mètres par degré que les repères du terrain (utils/geo.ts).
    expect((nord - sud) * 110540).toBeCloseTo(100, 2)
  })

  it('montre aussi les voisins, au moins 100 m autour', () => {
    const repere = { taille_cellule_m: 2, rotation_deg: 0 }
    expect(abordsDuTerrain([[0, 0], [20, 0], [20, 10]], repere)).toEqual({ estMin: -100, estMax: 140, nordMin: -120, nordMax: 100 })
  })

  it('garde l’image tant qu’elle couvre la vue avec assez de finesse', () => {
    const d = demandePourVue(vue, abords, 5, null)!
    expect(d.emprise).toEqual(elargir(vue, 25))
    const glissee = { ...vue, estMin: -30, estMax: 70 }
    expect(demandePourVue(glissee, abords, 5, d)).toBe(d)
    expect(demandePourVue({ ...vue, estMin: 0, estMax: 100 }, abords, 5, d)).not.toBe(d)
    expect(demandePourVue(vue, abords, 10, d)).not.toBe(d)
    expect(demandePourVue(vue, abords, 2, d)).not.toBe(d)
  })

  it('ne demande rien loin du terrain', () => {
    expect(demandePourVue({ estMin: 600, estMax: 700, nordMin: 0, nordMax: 50 }, abords, 5, null)).toBeNull()
  })
})
