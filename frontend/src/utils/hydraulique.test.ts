import { describe, expect, it } from 'vitest'

import type { HydrauliqueBaissiere } from '../api/client'
import { bilanZone, partRetenue, texteSurface, verdict } from './hydraulique'

function baissiere(id: number, excedents: [number, number], plus: Partial<HydrauliqueBaissiere> = {}) {
  return {
    element_id: id,
    capacite_m3: 5,
    vers_id: null,
    origine_surface: 'relief',
    surface_alimentation_m2: 1234.4,
    profondeur_decennale_m: null,
    volumes: excedents.map((excedent_m3, i) => ({
      retour_ans: i ? 100 : 10,
      pluie_mm: 40,
      ruissele_m3: i ? 20 : 10,
      recu_m3: 0,
      infiltre_m3: 0,
      excedent_m3,
    })),
    ...plus,
  } as HydrauliqueBaissiere
}

describe('dimensionnement des baissières', () => {
  it('dit ce que la baissière retient', () => {
    expect(verdict(baissiere(1, [0, 0])).texte).toContain('même la pluie centennale')
    expect(verdict(baissiere(1, [0, 3])).suffisante).toBe(true)
    const insuffisante = verdict(baissiere(1, [4, 12], { profondeur_decennale_m: 0.55 }))
    expect(insuffisante).toEqual({
      suffisante: false,
      texte: 'Retient 60 % de la pluie décennale ; il faudrait 0,55 m de profondeur pour tout garder.',
    })
  })

  it('ne propose pas de creuser au-delà du raisonnable', () => {
    expect(verdict(baissiere(1, [8, 18], { profondeur_decennale_m: 1.8 })).texte).toContain('élargissez-la')
  })

  it('retient tout quand il n’arrive rien', () => {
    const b = baissiere(1, [0, 0])
    b.volumes.forEach((v) => (v.ruissele_m3 = 0))
    expect(partRetenue(b, 10)).toBe(1)
  })

  it('ne compte pas deux fois l’eau transmise dans la zone', () => {
    // 1 déborde dans 2, 2 hors de la zone.
    const bilan = bilanZone([baissiere(1, [4, 10], { vers_id: 2 }), baissiere(2, [1, 6], { vers_id: 9 })])
    expect(bilan.capacite).toBe(10)
    expect(bilan.decennale).toEqual({ ruissele: 20, sorti: 1 })
    expect(bilan.centennale).toEqual({ ruissele: 40, sorti: 6 })
    expect(bilan.debordent).toHaveLength(2)
  })

  it('dit d’où vient la surface', () => {
    expect(texteSurface(baissiere(1, [0, 0]), 'metrique').replace(/\s/g, ' ')).toBe('1 234 m² (d’après le relief)')
  })
})
