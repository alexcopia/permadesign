import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { create } from 'zustand'

// Pile d'annulation/rétablissement. Chaque commande porte son action inverse
// (annuler) et sa réexécution (refaire), exprimées via l'API. Les ids d'éléments
// restent stables (restauration avec id d'origine), donc une commande enregistrée
// reste valide après d'autres annulations/rétablissements.
export interface Commande {
  label: string
  annuler: () => Promise<void>
  refaire: () => Promise<void>
}

interface HistoriqueState {
  passe: Commande[]
  futur: Commande[]
  enregistrer: (commande: Commande) => void
  reinitialiser: () => void
}

const LIMITE = 100

export const useHistoriqueStore = create<HistoriqueState>((set) => ({
  passe: [],
  futur: [],
  // Une nouvelle action efface le futur (rétablissements devenus caducs).
  enregistrer: (commande) => set((s) => ({ passe: [...s.passe, commande].slice(-LIMITE), futur: [] })),
  reinitialiser: () => set({ passe: [], futur: [] }),
}))

// Fabrique : modification réversible (annuler applique l'état d'avant, refaire
// celui d'après).
export function commandeModif<T>(
  label: string,
  appliquer: (valeur: T) => Promise<unknown>,
  avant: T,
  apres: T,
): Commande {
  return {
    label,
    annuler: async () => {
      await appliquer(avant)
    },
    refaire: async () => {
      await appliquer(apres)
    },
  }
}

// Fabrique : création (annuler = supprimer, refaire = restaurer avec le même id).
export function commandeCreation(
  label: string,
  supprimer: () => Promise<unknown>,
  restaurer: () => Promise<unknown>,
): Commande {
  return {
    label,
    annuler: async () => {
      await supprimer()
    },
    refaire: async () => {
      await restaurer()
    },
  }
}

// Fabrique : suppression (inverse de la création).
export function commandeSuppression(
  label: string,
  restaurer: () => Promise<unknown>,
  supprimer: () => Promise<unknown>,
): Commande {
  return commandeCreation(label, restaurer, supprimer)
}

export function useHistorique(scenarioId: number) {
  const queryClient = useQueryClient()
  const passe = useHistoriqueStore((s) => s.passe)
  const futur = useHistoriqueStore((s) => s.futur)

  const invalider = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ['scenarios', scenarioId] }),
    [queryClient, scenarioId],
  )

  const annuler = useCallback(async () => {
    const s = useHistoriqueStore.getState()
    const commande = s.passe.at(-1)
    if (!commande) return
    await commande.annuler()
    useHistoriqueStore.setState({ passe: s.passe.slice(0, -1), futur: [...s.futur, commande] })
    invalider()
  }, [invalider])

  const refaire = useCallback(async () => {
    const s = useHistoriqueStore.getState()
    const commande = s.futur.at(-1)
    if (!commande) return
    await commande.refaire()
    useHistoriqueStore.setState({ futur: s.futur.slice(0, -1), passe: [...s.passe, commande] })
    invalider()
  }, [invalider])

  return { annuler, refaire, peutAnnuler: passe.length > 0, peutRefaire: futur.length > 0 }
}
