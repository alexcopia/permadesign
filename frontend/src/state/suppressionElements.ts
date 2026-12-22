// Suppression et restauration de lots d'éléments, avec leur historique.

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { api, type ScenarioDetail } from '../api/client'
import { texteSuppression } from '../canvas/bulle'
import { pointReference } from '../canvas/geometrieUtils'
import { vueTropLoin } from '../canvas/lod'
import { ZONE_BAISSIERES } from '../utils/baissieres'
import { commandeSuppression, useHistoriqueStore } from './historique'
import { useUIStore } from './uiStore'

// Un par un, dans l'ordre : chaque suppression garde, côté serveur, l'état laissé
// par la précédente (rattachement des enfants d'un groupe).
export async function supprimerElements(ids: number[], supprime?: (id: number) => void) {
  for (const id of ids) {
    await api.supprimerElement(id)
    supprime?.(id)
  }
}

// Ordre inverse de la suppression : un groupe et ses enfants se retrouvent.
export async function restaurerElements(ids: number[]) {
  for (const id of [...ids].reverse()) await api.restaurerElement(id)
}

// Supprime puis historise ce qui l'a réellement été (tout, ou le début du lot si
// le serveur en refuse un).
export async function supprimerEtHistoriser(ids: number[]) {
  const supprimes: number[] = []
  try {
    await supprimerElements(ids, (id) => supprimes.push(id))
  } finally {
    if (supprimes.length > 0) {
      useHistoriqueStore.getState().enregistrer(
        commandeSuppression(
          'Suppression',
          () => restaurerElements(supprimes),
          () => supprimerElements(supprimes),
        ),
      )
    }
  }
}

// De loin, un élément qui disparaît se remarque à peine : une bulle le dit, à sa
// place, et rappelle comment revenir en arrière.
export function signalerSuppression(scenario: ScenarioDetail, ids: number[]) {
  const ui = useUIStore.getState()
  if (ids.length === 0 || !vueTropLoin(ui)) return
  const element = scenario.elements.find((e) => e.id === ids[ids.length - 1])
  ui.afficherBulle(texteSuppression(ids.length), element ? pointReference(element.geometrie) : null)
}

// Une zone de baissières part avec les siennes, supprimées avant elle : à la
// restauration, elles la retrouvent.
export function avecBaissieresDeZone(scenario: ScenarioDetail, ids: number[]): number[] {
  const zones = new Set(
    scenario.elements.filter((e) => ids.includes(e.id) && e.type_catalogue === ZONE_BAISSIERES).map((e) => e.id),
  )
  if (zones.size === 0) return ids
  const enfants = scenario.elements.filter((e) => e.parent_id != null && zones.has(e.parent_id)).map((e) => e.id)
  return [...enfants, ...ids.filter((id) => !enfants.includes(id))]
}

export function useSupprimerElements(scenario: ScenarioDetail) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (ids: number[]) => supprimerEtHistoriser(avecBaissieresDeZone(scenario, ids)),
    onSuccess: (_, ids) => signalerSuppression(scenario, ids),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['scenarios', scenario.id] }),
  })
}
