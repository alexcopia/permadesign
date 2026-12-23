import { api, type FluxCreate } from '../api/client'
import { useCreerFlux } from '../api/hooks'
import { commandeCreation, useHistoriqueStore } from './historique'

// Crée un flux et l'historise.
export function useCreerFluxHistorise(scenarioId: number) {
  const creer = useCreerFlux(scenarioId)
  const enregistrer = useHistoriqueStore((s) => s.enregistrer)
  return async (data: FluxCreate) => {
    const cree = await creer.mutateAsync(data)
    enregistrer(
      commandeCreation(
        'Création de flux',
        () => api.supprimerFlux(cree.id),
        () => api.restaurerFlux(scenarioId, cree),
      ),
    )
    return cree
  }
}
