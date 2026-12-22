import { useMemo } from 'react'

import type { ScenarioDetail, Terrain, TypeCatalogue } from '../api/client'
import { useModeleTerrain, useRelief } from '../api/hooks'
import { altitudeLocale, deltaPatch } from '../utils/altitude'
import { grilleVersLocal } from '../utils/geo'
import { conduitDeLEau } from './courant'
import type { Point2D } from './projection'

// Altitude du design (relief initial + modelé des ouvrages) au point de grille,
// pour le sens du courant sur le plan 2D ; null sans relief. Chargée seulement si
// le scénario a des lignes d'eau.
export function useAltitudeDesign(
  scenario: ScenarioDetail,
  terrain: Terrain | undefined,
  typesParSlug: Map<string, TypeCatalogue>,
): ((p: Point2D) => number) | null {
  const actif = scenario.elements.some(
    (e) => e.geometrie.type === 'ligne' && conduitDeLEau(typesParSlug.get(e.type_catalogue)),
  )
  const { data: relief } = useRelief(actif ? scenario.terrain_id : 0)
  // Version consultée : le modelé courant ne lui correspond pas.
  const { data: modele } = useModeleTerrain(scenario.id, actif && !scenario.version_consultee)
  const patchs = scenario.version_consultee ? undefined : modele?.patchs
  return useMemo(() => {
    if (!relief || !terrain) return null
    return (p) => {
      const local = grilleVersLocal(p, terrain)
      return (patchs ?? []).reduce(
        (z, patch) => z + deltaPatch(patch, local.est, local.nord),
        altitudeLocale(relief, local),
      )
    }
  }, [relief, patchs, terrain])
}
