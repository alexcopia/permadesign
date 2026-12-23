import { useEffect } from 'react'

import type { ElementScenario, ScenarioDetail, Terrain } from '../api/client'
import { useElementsAssocies } from '../api/hooks'
import { useUIStore } from './uiStore'

// Éléments d'autres cartes à montrer sur celle-ci. Une version consultée ne montre que
// son instantané : ils n'y figurent pas. Masqués, ils ne restent pas sélectionnés.
export function useCalqueAssocies(
  scenario: ScenarioDetail | undefined,
  terrain: Terrain | undefined,
): { associes: ElementScenario[] | undefined; affiches: boolean } {
  const affiches = useUIStore((s) => s.afficherAssocies)
  const actif = scenario != null && terrain != null && !scenario.version_consultee
  const { data } = useElementsAssocies(scenario?.terrain_id ?? 0, actif)
  const associes = actif ? data : undefined

  useEffect(() => {
    if (affiches || !associes) return
    const ids = new Set(associes.map((e) => e.id))
    const { selectionIds, setSelection } = useUIStore.getState()
    if (selectionIds.some((id) => ids.has(id))) setSelection(selectionIds.filter((id) => !ids.has(id)))
  }, [affiches, associes])

  return { associes, affiches }
}
