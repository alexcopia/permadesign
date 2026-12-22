// Suppression et restauration de lots d'éléments, avec leur historique.

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { api } from '../api/client'
import { commandeSuppression, useHistoriqueStore } from './historique'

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

export function useSupprimerElements(scenarioId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: supprimerEtHistoriser,
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['scenarios', scenarioId] }),
  })
}
