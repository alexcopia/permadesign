import { useMe, useTerrain } from '../api/hooks'

// Les zones de sol relèvent du propriétaire du terrain, comme la fiche Sol ; tenir
// le stylo d'un scénario ne suffit pas.
export function useSolsModifiables(terrainId: number): boolean {
  const { data: terrain } = useTerrain(terrainId)
  const { data: moi } = useMe()
  return terrain != null && moi != null && (terrain.owner_id === null || terrain.owner_id === moi.id)
}
