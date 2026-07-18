import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  api,
  type ElementCreate,
  type ElementUpdate,
  type ScenarioDetail,
  type TerrainCreate,
} from './client'

export function useTerrains() {
  return useQuery({ queryKey: ['terrains'], queryFn: api.listerTerrains })
}

export function useTerrain(terrainId: number) {
  return useQuery({
    queryKey: ['terrains', terrainId],
    queryFn: () => api.obtenirTerrain(terrainId),
  })
}

export function useScenarios(terrainId: number) {
  return useQuery({
    queryKey: ['terrains', terrainId, 'scenarios'],
    queryFn: () => api.listerScenarios(terrainId),
  })
}

export function useScenario(scenarioId: number) {
  return useQuery({
    queryKey: ['scenarios', scenarioId],
    queryFn: () => api.obtenirScenario(scenarioId),
  })
}

export function useApercuEvaluation(scenarioId: number) {
  return useQuery({
    queryKey: ['scenarios', scenarioId, 'evaluation'],
    queryFn: () => api.apercuEvaluation(scenarioId),
  })
}

export function useCreerTerrain() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: TerrainCreate) => api.creerTerrain(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['terrains'] }),
  })
}

export function useCreerScenario(terrainId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (nom: string) => api.creerScenario(terrainId, nom),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['terrains', terrainId, 'scenarios'] }),
  })
}

export function useCreerElement(scenarioId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: ElementCreate) => api.creerElement(scenarioId, data),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['scenarios', scenarioId] }),
  })
}

export function useModifierElement(scenarioId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ elementId, data }: { elementId: number; data: ElementUpdate }) =>
      api.modifierElement(elementId, data),
    onSuccess: (elementMisAJour) => {
      // Réinjecte l'élément retourné dans le cache avant l'invalidation, pour
      // qu'un drag relâché ne fasse pas revenir brièvement l'ancienne position.
      queryClient.setQueryData<ScenarioDetail>(['scenarios', scenarioId], (ancien) =>
        ancien
          ? {
              ...ancien,
              elements: ancien.elements.map((e) =>
                e.id === elementMisAJour.id ? elementMisAJour : e,
              ),
            }
          : ancien,
      )
      queryClient.invalidateQueries({ queryKey: ['scenarios', scenarioId] })
    },
  })
}

export function useSupprimerElement(scenarioId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (elementId: number) => api.supprimerElement(elementId),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['scenarios', scenarioId] }),
  })
}
