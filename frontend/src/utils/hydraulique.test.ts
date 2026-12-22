import { describe, expect, it } from 'vitest'

import type { HydrauliqueBaissiere } from '../api/client'
import { aideCouvertures, aideSols, bilanZone, partRetenue, texteCouvertures, texteSols, texteSurface, valeurRetenue, verdict } from './hydraulique'

const espaces = (texte?: string) => texte?.replace(/\s/g, ' ')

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

  it('dit ce qui couvre le bassin, et ce qui est supposé', () => {
    const couvertures = [
      { couverture: 'Boisé', part: 0.62, coefficient: 0.35, supposee: false },
      { couverture: 'Prairie', part: 0.376, coefficient: 0.36, supposee: true },
      { couverture: 'Imperméable', part: 0.004, coefficient: 1, supposee: false },
    ]
    const hypotheses = { occupation: 'Boisé', estimees: ['occupation'] } as HydrauliqueBaissiere['hypotheses']
    const b = baissiere(1, [0, 0], { couvertures, hypotheses })
    expect(espaces(texteCouvertures(b))).toBe('Boisé 62 %, Prairie 38 % (supposé), Imperméable < 1 %')
    expect(espaces(valeurRetenue(b, 'occupation'))).toBe('Estimé : Boisé 62 %, Prairie 38 % (supposé), Imperméable < 1 %')
    expect(aideCouvertures(b)).toContain('boisé 35 %, prairie 36 %, imperméable 100 %. Supposé :')
    const saisie = baissiere(1, [0, 0], { couvertures: couvertures.slice(0, 1) })
    expect(texteCouvertures(saisie)).toBe('Boisé')
    expect(aideCouvertures(saisie)).not.toContain('Supposé')
  })

  it('dit sur quels sols est le bassin', () => {
    const hypotheses = { infiltration_mm_h: 16.75, estimees: ['type_sol'] } as unknown as HydrauliqueBaissiere['hypotheses']
    const sols = [
      { sol: 'Argileux compact', part: 0.7, general: false },
      { sol: 'Limono-argileux', part: 0.3, general: true },
    ]
    const b = baissiere(1, [0, 0], { sols, hypotheses })
    expect(espaces(texteSols(b))).toBe('Argileux compact 70 %, Limono-argileux 30 % (sol général)')
    expect(valeurRetenue({ ...b, hypotheses: { ...hypotheses, estimees: ['infiltration_mm_h'] } }, 'infiltration_mm_h')).toBe('Estimé : 16,8')
    expect(aideSols(b)).toMatch(/16,8 mm\/h.*fiche du terrain/)
    // Sans zone de sol, rien à distinguer.
    expect(texteSols(baissiere(1, [0, 0], { sols: sols.slice(1) }))).toBe('Limono-argileux')
  })

  it('dit d’où vient la surface', () => {
    expect(texteSurface(baissiere(1, [0, 0]), 'metrique').replace(/\s/g, ' ')).toBe('1 234 m² (d’après le relief)')
  })
})
