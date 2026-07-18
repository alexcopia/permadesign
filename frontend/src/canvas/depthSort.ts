import type { Geometrie } from '../api/client'
import { pointReference } from './geometrieUtils'

// Tri en profondeur : dessine de l'arrière (x + y faible) vers l'avant.
export function trierParProfondeur<T extends { geometrie: Geometrie }>(elements: T[]): T[] {
  return [...elements].sort((a, b) => {
    const pa = pointReference(a.geometrie)
    const pb = pointReference(b.geometrie)
    return pa.x + pa.y - (pb.x + pb.y)
  })
}
