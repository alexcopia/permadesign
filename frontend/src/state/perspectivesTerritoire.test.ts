import { describe, expect, it } from 'vitest'

import type { Catalogue, ScenarioDetail } from '../api/client'
import { ECHANGES, filtrePerspective, isoler, KEYLINES, perspectivesTerritoire } from './perspectivesTerritoire'

const type = (slug: string, est_zone: string | null = null, categories_menu: string[] = []) => ({ slug, est_zone, categories_menu })
const catalogue = {
  types: [
    type('terrain_integre', 'terrain'), type('baissiere'), type('haie'), type('secteur_vent', 'secteur'),
    type('pole_energie', 'pole'), type('methanisation', null, ['communs']), type('element_libre'), type('zone_sol', 'sol'),
  ],
} as unknown as Catalogue
const element = (id: number, type_catalogue: string, plus = {}) => ({ id, type_catalogue, visible: true, ...plus })
const scenario = {
  elements: [
    element(1, 'terrain_integre'), element(2, 'baissiere'), element(3, 'haie'), element(4, 'secteur_vent'),
    element(5, 'pole_energie'), element(6, 'methanisation'), element(7, 'element_libre'), element(8, 'zone_sol'),
    element(-9, 'haie', { provenance: {} }),
  ],
  flux: [{ id: 1, visible: true }],
} as unknown as ScenarioDetail
const visibles = (s: ScenarioDetail) => s.elements.filter((e) => e.visible).map((e) => e.id)

describe('perspectives d’un territoire', () => {
  it('range chaque élément de cette carte au moins une fois, sols à part', () => {
    const ranges = perspectivesTerritoire(scenario, catalogue)
    const contenu = Object.fromEntries(ranges.map((p) => [p.cle, p.elements.map((e) => e.id)]))
    expect(contenu).toMatchObject({ terrains: [1], keylines: [2], continuites: [3], secteurs: [4], poles: [5], communs: [6], autres: [7] })
  })

  it('isole une perspective, terrains en repère, sans rien enregistrer', () => {
    const isole = isoler(scenario, KEYLINES, filtrePerspective(KEYLINES, catalogue))
    expect(visibles(isole)).toEqual([1, 2])
    expect(isole.flux[0].visible).toBe(false)
    expect(visibles(scenario)).toHaveLength(9)
  })

  it('garde les flux et les lieux d’échange dans la vue des échanges', () => {
    const isole = isoler(scenario, ECHANGES, filtrePerspective(ECHANGES, catalogue))
    expect(visibles(isole)).toEqual([1, 5, 6])
    expect(isole.flux[0].visible).toBe(true)
  })
})
