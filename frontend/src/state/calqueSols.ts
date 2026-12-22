import { useEffect } from 'react'

import type { ScenarioDetail } from '../api/client'
import { ZONE_SOL } from '../utils/sols'
import { useUIStore } from './uiStore'

// Calque des zones de sol. En dessiner ou en sélectionner une l'affiche ; le masquer
// l'emporte toujours, et abandonne alors le dessin ou la sélection en cours.
export function useCalqueSols(scenario: ScenarioDetail | undefined): { affiche: boolean; solSelectionne: boolean } {
  const affiche = useUIStore((s) => s.afficherSols)
  const setAfficherSols = useUIStore((s) => s.setAfficherSols)
  const selectionIds = useUIStore((s) => s.selectionIds)
  const outilSol = useUIStore((s) => s.outilArme?.type === ZONE_SOL)
  const elements = scenario?.elements
  const solSelectionne = elements?.some((e) => e.type_catalogue === ZONE_SOL && selectionIds.includes(e.id)) ?? false

  useEffect(() => {
    if (outilSol || solSelectionne) setAfficherSols(true)
  }, [outilSol, solSelectionne, setAfficherSols])

  useEffect(() => {
    // État relu : l'effet précédent vient peut-être de réafficher le calque.
    const ui = useUIStore.getState()
    if (affiche || ui.afficherSols) return
    if (ui.outilArme?.type === ZONE_SOL) ui.desarmerOutil()
    const sols = new Set(elements?.filter((e) => e.type_catalogue === ZONE_SOL).map((e) => e.id))
    if (ui.selectionIds.some((id) => sols.has(id))) ui.setSelection(ui.selectionIds.filter((id) => !sols.has(id)))
  }, [affiche, elements])

  return { affiche, solSelectionne }
}
