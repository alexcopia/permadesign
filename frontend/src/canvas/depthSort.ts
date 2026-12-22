import type { Geometrie } from '../api/client'
import { mesureGeometrie, pointReference } from './geometrieUtils'

// Tri en profondeur : dessine de l'arrière (x + y faible) vers l'avant.
export function trierParProfondeur<T extends { geometrie: Geometrie }>(elements: T[]): T[] {
  return [...elements].sort((a, b) => {
    const pa = pointReference(a.geometrie)
    const pb = pointReference(b.geometrie)
    return pa.x + pa.y - (pb.x + pb.y)
  })
}

// Zones de sol : les plus petites en dernier, donc devant. Une poche dans une autre
// zone reste visible et cliquable.
export function trierParEtendue<T extends { geometrie: Geometrie }>(zones: T[]): T[] {
  const aire = (z: T) => mesureGeometrie(z.geometrie)?.valeur ?? 0
  return [...zones].sort((a, b) => aire(b) - aire(a))
}
