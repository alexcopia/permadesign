import { beforeEach, describe, expect, it, vi } from 'vitest'

const appels: string[] = []
let refuse: number | null = null

vi.mock('../api/client', () => ({
  api: {
    // Réponses d'autant plus lentes que l'id est petit : des appels lancés en
    // parallèle se termineraient dans le désordre.
    supprimerElement: async (id: number) => {
      await new Promise((r) => setTimeout(r, 10 - id))
      if (id === refuse) throw new Error('refusé')
      appels.push(`supprimer ${id}`)
    },
    restaurerElement: async (id: number) => {
      await new Promise((r) => setTimeout(r, 10 - id))
      appels.push(`restaurer ${id}`)
    },
  },
}))

import type { ScenarioDetail } from '../api/client'
import { useHistoriqueStore } from './historique'
import { signalerSuppression, supprimerEtHistoriser } from './suppressionElements'
import { useUIStore } from './uiStore'

beforeEach(() => {
  appels.length = 0
  refuse = null
  useHistoriqueStore.getState().reinitialiser()
})

describe('suppression d’un lot d’éléments', () => {
  it('supprime dans l’ordre, restaure dans l’ordre inverse', async () => {
    await supprimerEtHistoriser([1, 2, 3])
    const [commande] = useHistoriqueStore.getState().passe
    await commande.annuler()
    await commande.refaire()
    expect(appels).toEqual([
      'supprimer 1', 'supprimer 2', 'supprimer 3',
      'restaurer 3', 'restaurer 2', 'restaurer 1',
      'supprimer 1', 'supprimer 2', 'supprimer 3',
    ])
  })

  it('n’historise que ce qui a été supprimé', async () => {
    refuse = 2
    await expect(supprimerEtHistoriser([1, 2, 3])).rejects.toThrow('refusé')
    const { passe } = useHistoriqueStore.getState()
    expect(passe).toHaveLength(1)
    await passe[0].annuler()
    expect(appels).toEqual(['supprimer 1', 'restaurer 1'])
  })

  it('n’historise rien si rien n’a été supprimé', async () => {
    refuse = 1
    await expect(supprimerEtHistoriser([1])).rejects.toThrow('refusé')
    expect(useHistoriqueStore.getState().passe).toEqual([])
  })
})

describe('bulle de suppression', () => {
  const scenario = {
    elements: [{ id: 7, geometrie: { type: 'point', x: 3, y: 4 } }],
  } as unknown as ScenarioDetail
  const bulleApres = (zoom: number, moteur3D: boolean, ids = [7]) => {
    const { camera } = useUIStore.getState()
    useUIStore.setState({ bulle: null, moteur3D, camera: { ...camera, zoom } })
    signalerSuppression(scenario, ids)
    return useUIStore.getState().bulle
  }

  it('de loin, le dit à la place de l’élément', () => {
    expect(bulleApres(0.1, false)).toMatchObject({
      texte: 'Élément supprimé, Ctrl+Z pour annuler',
      monde: { x: 3, y: 4 },
    })
  })

  it('se tait de près, en 3D, et si rien n’est supprimé', () => {
    expect(bulleApres(0.5, false)).toBeNull()
    expect(bulleApres(0.1, true)).toBeNull()
    expect(bulleApres(0.1, false, [])).toBeNull()
  })
})
