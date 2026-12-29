import type { Catalogue, ScenarioDetail, Terrain } from '../../api/client'
import { estTerritoire } from '../../utils/territoire'
import { pointsCadrageScenario, rendreVue } from './renduHorsEcran'

// Image du plan entier, sans ce qui est masqué : celle que l'ERP montre au client.
export function rendrePlan(scenario: ScenarioDetail, catalogue: Catalogue, terrain: Terrain): Promise<string> {
  const parcelle = (terrain.contour as [number, number][] | null) ?? null
  const visibles = scenario.elements.filter((e) => e.visible)
  return rendreVue({
    aDessiner: visibles,
    flux: [],
    elementsParId: new Map(visibles.map((e) => [e.id, e])),
    catalogue,
    pointsCadrage: pointsCadrageScenario(visibles, parcelle),
    rotationDeg: terrain.rotation_deg,
    tailleCelluleM: terrain.taille_cellule_m,
    territoire: estTerritoire(terrain),
    parcelle,
  })
}
