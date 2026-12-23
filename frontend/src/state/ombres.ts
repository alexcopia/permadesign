// Ombres portées par le relief et les grands bâtiments : calculées par le serveur, qui
// les pose en zones. Une seule action à annuler.

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { api, type OmbresRequest } from '../api/client'
import { useHistoriqueStore } from './historique'
import { restaurerElements, supprimerElements } from './suppressionElements'
import { useUIStore } from './uiStore'

export function useCalculerOmbres(scenarioId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (reglages: OmbresRequest) => api.calculerOmbres(scenarioId, reglages),
    onSuccess: ({ creees, supprimees }) => {
      if (creees.length === 0) {
        useUIStore.getState().afficherBulle('Aucune ombre portée à ce réglage', null)
      }
      if (creees.length + supprimees.length === 0) return
      useHistoriqueStore.getState().enregistrer({
        label: 'Ombres portées',
        annuler: async () => {
          await supprimerElements(creees)
          await restaurerElements(supprimees)
        },
        refaire: async () => {
          await supprimerElements(supprimees)
          await restaurerElements(creees)
        },
      })
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['scenarios', scenarioId] }),
  })
}
