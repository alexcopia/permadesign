import { describe, expect, it } from 'vitest'

import type { ElementScenario, ScenarioDetail } from '../api/client'
import { elementSousCurseur } from '../canvas/hitTest'
import { trierParEtendue } from '../canvas/depthSort'
import { appliquerCalqueSols, couleurSol, etiquetteSol } from './sols'

const carre = (cote: number, x = 0) => ({
  type: 'polygone' as const,
  points: [[x, x], [x + cote, x], [x + cote, x + cote], [x, x + cote]] as [number, number][],
})
const element = (id: number, type: string, visible: boolean, cote = 1, x = 0) =>
  ({ id, type_catalogue: type, visible, attributs: {}, geometrie: carre(cote, x) }) as unknown as ElementScenario

describe('zones de sol', () => {
  it('le calque ne touche qu’à elles, et rend le même objet si rien ne change', () => {
    const scenario = {
      elements: [element(1, 'zone_sol', true), element(2, 'zone_permacole', true), element(3, 'mare', false)],
    } as unknown as ScenarioDetail
    expect(appliquerCalqueSols(scenario, true)).toBe(scenario)
    expect(appliquerCalqueSols(scenario, false).elements.map((e) => e.visible)).toEqual([false, true, false])
  })

  it('l’étiquette dit la texture et l’infiltration mesurée, même nulle', () => {
    expect(etiquetteSol({ nom: 'Veine', attributs: { texture: 'argileuse', infiltration_mm_h: 0 } })).toBe('argileuse · 0 mm/h')
    expect(etiquetteSol({ nom: 'Veine', attributs: {} })).toBe('Veine')
    expect(etiquetteSol({ nom: null, attributs: null })).toBe('sol ?')
    expect(couleurSol({ texture: 'argileuse' })).not.toBe(couleurSol({}))
  })
})

describe('poche dans une zone de sol', () => {
  it('elle est devant : c’est elle qu’on touche', () => {
    const zones = trierParEtendue([element(1, 'zone_sol', true, 2, 4), element(2, 'zone_sol', true, 10)])
    expect(zones.map((z) => z.id)).toEqual([2, 1])
    const toucher = (x: number) => elementSousCurseur(zones, { x, y: x }, { x, y: x }, (p) => p)?.id
    expect(toucher(5)).toBe(1)
    expect(toucher(2)).toBe(2)
  })
})
