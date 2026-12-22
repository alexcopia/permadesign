import { beforeEach, describe, expect, it, vi } from 'vitest'

const appels: string[] = []
let statut: number | null = null

vi.mock('../api/client', () => {
  class ErreurApi extends Error {
    readonly statut: number
    constructor(message: string, statut: number) {
      super(message)
      this.statut = statut
    }
  }
  return {
    ErreurApi,
    api: {
      supprimerElement: async (id: number) => void appels.push(`supprimer ${id}`),
      restaurerElement: async (id: number) => void appels.push(`restaurer ${id}`),
      modifierElement: async (id: number, d: { attributs: { denivele_m?: number } }) =>
        void appels.push(`modifier ${id} ${d.attributs.denivele_m}`),
      genererBaissieres: async (id: number, ecraser: boolean) => {
        appels.push(`générer ${id} ${ecraser}`)
        if (statut && !ecraser) throw new ErreurApi('1 baissière(s) retouchée(s)', statut)
        return { creees: [30, 31], supprimees: [20, 21], attributs: { denivele_m: 2 }, suit_le_relief: true }
      },
    },
  }
})

import type { ElementScenario, ScenarioDetail } from '../api/client'
import { retracerBaissieres } from './generationBaissieres'
import { useHistoriqueStore } from './historique'
import { avecBaissieresDeZone } from './suppressionElements'

const zone = {
  id: 9,
  type_catalogue: 'zone_baissieres',
  attributs: { denivele_m: 1 },
  geometrie: { type: 'polygone', points: [[0, 0], [1, 0], [1, 1]] },
} as unknown as ElementScenario

beforeEach(() => {
  appels.length = 0
  statut = null
  useHistoriqueStore.getState().reinitialiser()
  vi.unstubAllGlobals()
})

describe('tracé des baissières d’une zone', () => {
  it('s’annule et se rétablit en une fois, réglages compris', async () => {
    await retracerBaissieres(zone, { denivele_m: 2 })
    expect(appels).toEqual(['modifier 9 2', 'générer 9 false'])
    const [commande] = useHistoriqueStore.getState().passe
    appels.length = 0
    await commande.annuler()
    expect(appels).toEqual(['supprimer 30', 'supprimer 31', 'restaurer 21', 'restaurer 20', 'modifier 9 1'])
    appels.length = 0
    await commande.refaire()
    expect(appels).toEqual(['supprimer 20', 'supprimer 21', 'restaurer 31', 'restaurer 30', 'modifier 9 2'])
  })

  it('demande avant d’écraser des retouches', async () => {
    statut = 409
    const confirm = vi.fn(() => true)
    vi.stubGlobal('window', { confirm })
    await retracerBaissieres(zone)
    expect(confirm).toHaveBeenCalledOnce()
    expect(appels).toEqual(['générer 9 false', 'générer 9 true'])
  })

  it('rend les réglages d’avant si l’on renonce ou si le serveur refuse', async () => {
    statut = 409
    vi.stubGlobal('window', { confirm: () => false })
    await retracerBaissieres(zone, { denivele_m: 2 })
    expect(appels).toEqual(['modifier 9 2', 'générer 9 false', 'modifier 9 1'])
    statut = 422
    appels.length = 0
    await expect(retracerBaissieres(zone, { denivele_m: 2 })).rejects.toThrow()
    expect(appels.at(-1)).toBe('modifier 9 1')
    expect(useHistoriqueStore.getState().passe).toEqual([])
  })
})

it('une zone supprimée emporte ses baissières, avant elle', () => {
  const elements = [zone, { id: 20, parent_id: 9 }, { id: 21, parent_id: 9 }, { id: 5, parent_id: null }]
  const scenario = { elements } as unknown as ScenarioDetail
  expect(avecBaissieresDeZone(scenario, [5, 9, 20])).toEqual([20, 21, 5, 9])
  expect(avecBaissieresDeZone(scenario, [5, 20])).toEqual([5, 20])
})
