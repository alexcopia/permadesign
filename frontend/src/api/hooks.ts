import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  api,
  type AnnotationUpdate,
  type ElementCreate,
  type ElementUpdate,
  type FluxCreate,
  type FluxUpdate,
  type ScenarioDetail,
  type TerrainCreate,
  type TerrainUpdate,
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

export function useCatalogue() {
  return useQuery({ queryKey: ['catalogue'], queryFn: api.obtenirCatalogue, staleTime: Infinity })
}

export function useTypesFlux() {
  return useQuery({ queryKey: ['types-flux'], queryFn: api.listerTypesFlux, staleTime: Infinity })
}

export function useGuildesModeles(zone: number | null) {
  return useQuery({
    queryKey: ['referentiel-guildes', zone],
    queryFn: () => api.rechercherGuildes(zone),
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

export function useSignalements(scenarioId: number) {
  return useQuery({
    queryKey: ['scenarios', scenarioId, 'signalements'],
    queryFn: () => api.listerSignalements(scenarioId),
  })
}

export function useNotations(scenarioId: number) {
  return useQuery({
    queryKey: ['scenarios', scenarioId, 'notations'],
    queryFn: () => api.listerNotations(scenarioId),
  })
}

function useInvalidationScenario(scenarioId: number) {
  const queryClient = useQueryClient()
  return () => {
    queryClient.invalidateQueries({ queryKey: ['scenarios', scenarioId] })
  }
}

export function useCreerTerrain() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: TerrainCreate) => api.creerTerrain(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['terrains'] }),
  })
}

export function useModifierTerrain(terrainId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: TerrainUpdate) => api.modifierTerrain(terrainId, data),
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

export function useDupliquerScenario(scenarioId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (nom: string) => api.dupliquerScenario(scenarioId, nom),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['terrains'] }),
  })
}

export function useCreerElement(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: (data: ElementCreate) => api.creerElement(scenarioId, data),
    onSuccess: invalider,
  })
}

export function useModifierElement(scenarioId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ elementId, data }: { elementId: number; data: ElementUpdate }) =>
      api.modifierElement(elementId, data),
    onSuccess: (elementMisAJour) => {
      // Réinjecte l'élément retourné avant l'invalidation pour éviter tout
      // retour visuel à l'ancienne position au relâchement d'un drag.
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
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: (elementId: number) => api.supprimerElement(elementId),
    onSuccess: invalider,
  })
}

export function useRegrouperElements(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: ({ elementIds, nom }: { elementIds: number[]; nom: string }) =>
      api.regrouperElements(scenarioId, elementIds, nom),
    onSuccess: invalider,
  })
}

export function useCreerFlux(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: (data: FluxCreate) => api.creerFlux(scenarioId, data),
    onSuccess: invalider,
  })
}

export function useModifierFlux(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: ({ fluxId, data }: { fluxId: number; data: FluxUpdate }) =>
      api.modifierFlux(fluxId, data),
    onSuccess: invalider,
  })
}

export function useSupprimerFlux(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: (fluxId: number) => api.supprimerFlux(fluxId),
    onSuccess: invalider,
  })
}

export function useCreerPerspective(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: (nom: string) => api.creerPerspective(scenarioId, nom),
    onSuccess: invalider,
  })
}

export function useRenommerPerspective(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: ({ perspectiveId, nom }: { perspectiveId: number; nom: string }) =>
      api.renommerPerspective(perspectiveId, nom),
    onSuccess: invalider,
  })
}

export function useSupprimerPerspective(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: (perspectiveId: number) => api.supprimerPerspective(perspectiveId),
    onSuccess: invalider,
  })
}

export function useAjouterElementPerspective(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: ({ perspectiveId, elementId }: { perspectiveId: number; elementId: number }) =>
      api.ajouterElementPerspective(perspectiveId, elementId),
    onSuccess: invalider,
  })
}

export function useRetirerElementPerspective(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: ({ perspectiveId, elementId }: { perspectiveId: number; elementId: number }) =>
      api.retirerElementPerspective(perspectiveId, elementId),
    onSuccess: invalider,
  })
}

export function useCreerAnnotation(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: ({ elementId, texte }: { elementId: number; texte?: string }) =>
      api.creerAnnotation(scenarioId, elementId, texte),
    onSuccess: invalider,
  })
}

export function useModifierAnnotation(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: ({ annotationId, data }: { annotationId: number; data: AnnotationUpdate }) =>
      api.modifierAnnotation(annotationId, data),
    onSuccess: invalider,
  })
}

export function useSupprimerAnnotation(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: (annotationId: number) => api.supprimerAnnotation(annotationId),
    onSuccess: invalider,
  })
}

export function useResoudreSignalement(scenarioId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, action }: { id: number; action: 'appliquer' | 'ignorer' }) =>
      api.resoudreSignalement(id, action),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['scenarios', scenarioId] }),
  })
}
