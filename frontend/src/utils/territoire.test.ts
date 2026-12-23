import { describe, expect, it } from 'vitest'

import type { ElementScenario, ScenarioDetail, TypeCatalogue } from '../api/client'
import { directionVent, ecartHachures, etiquetteContexte, iconeDElement } from './semiologie'
import { ajouterAssocies, etiquetteTerrain, propres, raisonProtection } from './territoire'

const provenance = { terrain_id: 1, code: 'DOM', nom: 'Domaine', echelle: 'territoire', scenario_id: 4, element_id: 7 } as const
const type = (slug: string, icone: Record<string, unknown> = {}) => ({ slug, libelle: slug, icone }) as unknown as TypeCatalogue

describe('territoire', () => {
  it('protège les éléments d’autres cartes et les terrains intégrés', () => {
    expect(raisonProtection({ type_catalogue: 'haie' }, false)).toBeNull()
    expect(raisonProtection({ type_catalogue: 'haie', provenance }, true)).toMatch(/depuis le territoire/)
    expect(raisonProtection({ type_catalogue: 'haie', provenance: { ...provenance, echelle: 'terrain' } }, true)).toMatch(/depuis ce terrain/)
    expect(raisonProtection({ type_catalogue: 'terrain_integre' }, true)).toMatch(/Terrain intégré/)
    expect(raisonProtection({ type_catalogue: 'zone_sol' }, false)).not.toBeNull()
    expect(raisonProtection({ type_catalogue: 'zone_sol' }, true)).toBeNull()
  })

  it('ajoute les éléments d’autres cartes sans toucher au scénario', () => {
    const scenario = { elements: [{ id: 1, visible: true }] } as unknown as ScenarioDetail
    const associes = [{ id: -5, visible: true, provenance }] as unknown as ElementScenario[]
    expect(ajouterAssocies(scenario, undefined, true)).toBe(scenario)
    const masques = ajouterAssocies(scenario, associes, false)
    expect(masques.elements.map((e) => e.visible)).toEqual([true, false])
    expect(scenario.elements).toHaveLength(1)
    expect(propres(masques.elements).map((e) => e.id)).toEqual([1])
    expect(propres(scenario.elements)).toBe(scenario.elements)
  })

  it('étiquette un terrain par son code quand son nom ne tient pas', () => {
    const e = { nom: 'Verger des Grandes Combes', attributs: { code: 'VGC' } } as unknown as ElementScenario
    expect(etiquetteTerrain(e, 400)).toBe('Verger des Grandes Combes')
    expect(etiquetteTerrain(e, 40)).toBe('VGC')
  })
})

describe('sémiologie', () => {
  it('hiérarchise les lignes et distingue l’état des corridors', () => {
    const epaisseur = (rang: string) => iconeDElement(type('voie', { epaisseur: 4 }), { rang }).epaisseur!
    expect(epaisseur('Structurante')).toBeGreaterThan(epaisseur('Liaison'))
    expect(epaisseur('Liaison')).toBeGreaterThan(epaisseur('Desserte'))
    expect(iconeDElement(type('limite', { pointille: true }), { rang: 'Propriété' }).pointille).toBe(false)
    const corridor = (etat: string) => iconeDElement(type('corridor_ecologique'), { trame: 'Bleue', etat })
    expect(corridor('Fonctionnel').pointille).toBe(false)
    expect(corridor('À créer').tirets).not.toEqual(corridor('À restaurer').tirets)
    expect(iconeDElement(type('haie', { epaisseur: 4 }), {}).epaisseur).toBe(4)
  })

  it('serre la trame avec l’aléa', () => {
    const ecarts = ['Faible', 'Moyen', 'Fort', 'Très fort'].map((alea) => ecartHachures({ alea }))
    expect(ecarts).toEqual([...ecarts].sort((a, b) => b - a))
  })

  it('oriente le vent d’après son origine et le nord du terrain', () => {
    // Vent d'ouest : il souffle vers l'est (+x), à rotation nulle.
    const est = directionVent({ origine: 'O' }, 0)!
    expect(est.x).toBeCloseTo(1)
    expect(est.y).toBeCloseTo(0)
    const nord = directionVent({ origine: 'N' }, 0)! // vers le sud : +y
    expect(nord.y).toBeCloseTo(1)
    const tourne = directionVent({ origine: 'O' }, 90)! // est = (cos t, sin t)
    expect(tourne.x).toBeCloseTo(0)
    expect(tourne.y).toBeCloseTo(1)
    expect(directionVent({}, 0)).toBeNull()
  })

  it('dit la mesure d’une contrainte', () => {
    const e = { nom: null, type_catalogue: 'ombre_portee', attributs: { saison: 'Hiver', part_jour_pct: 50 } } as unknown as ElementScenario
    expect(etiquetteContexte(e, type('Ombre portée'))).toBe('Ombre portée · hiver, ≥ 50 % du jour')
  })
})
