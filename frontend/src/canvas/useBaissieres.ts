import type { ElementScenario, PatchModele, ReliefTerrain, ScenarioDetail, Terrain } from '../api/client'
import { useModeleTerrain, useRelief } from '../api/hooks'
import {
  type Altitude,
  BAISSIERE,
  type Baissiere,
  type Cascade,
  cascades,
  creerSolLisse,
  decrireBaissiere,
} from '../utils/baissieres'
import { propres } from '../utils/territoire'
import { type SignalementBaissieres, signalementsBaissieres } from '../utils/signalementsBaissieres'

export interface Baissieres {
  descriptions: Map<number, Baissiere>
  cascades: Map<number, Cascade>
  sol: Altitude | null
  // Toutes baissières confondues, même masquées : le problème demeure.
  signalements: SignalementBaissieres[]
}

const AUCUN: ElementScenario[] = []
const VIDE: Baissieres = { descriptions: new Map(), cascades: new Map(), sol: null, signalements: [] }

// Dernier résultat, partagé par la carte et la fiche : mêmes entrées, même calcul.
function garderDernier<A extends unknown[], R>(calcul: (...args: A) => R): (...args: A) => R {
  let dernier: { args: A; resultat: R } | null = null
  return (...args) => {
    if (!dernier || args.some((a, i) => a !== dernier!.args[i])) dernier = { args, resultat: calcul(...args) }
    return dernier.resultat
  }
}

const solDuDesign = garderDernier(
  (relief: ReliefTerrain, patchs: PatchModele[] | undefined, terrassements: string, terrain: Terrain) => {
    const ids = new Set(terrassements.split(',').map(Number))
    return creerSolLisse(relief, (patchs ?? []).filter((p) => ids.has(p.element_id)), terrain)
  },
)

const elementsPropres = garderDernier(propres)

const decrireToutes = garderDernier(
  (elements: ElementScenario[], sol: Altitude | null, terrain: Terrain): Baissieres => {
    const toutes = new Map<number, Baissiere>()
    const descriptions = new Map<number, Baissiere>()
    for (const e of elements) {
      const d = decrireBaissiere(e, e.geometrie, sol, terrain.taille_cellule_m)
      if (!d) continue
      toutes.set(e.id, d)
      if (e.visible) descriptions.set(e.id, d)
    }
    const visibles = elements.filter((e) => e.visible)
    return {
      descriptions,
      cascades: cascades(visibles, descriptions, sol, terrain.taille_cellule_m),
      sol,
      signalements: signalementsBaissieres(elements, toutes),
    }
  },
)

// Repères, pentes et cascades des baissières visibles du scénario. Le relief n'est
// chargé que s'il y en a. Celles d'une autre carte sont décrites sur la leur.
export function useBaissieres(scenario: ScenarioDetail | undefined, terrain: Terrain | undefined): Baissieres {
  const elements = elementsPropres(scenario?.elements ?? AUCUN)
  const actif = elements.some((e) => e.type_catalogue === BAISSIERE)
  const { data: relief } = useRelief(actif && scenario ? scenario.terrain_id : 0)
  // Version consultée : le modelé courant ne lui correspond pas.
  const consultee = Boolean(scenario?.version_consultee)
  const terrassements = elements
    .filter((e) => e.type_catalogue === 'terrassement')
    .map((e) => e.id)
    .join()
  const { data: modele } = useModeleTerrain(scenario?.id ?? 0, actif && !consultee && terrassements !== '')
  if (!actif || !terrain) return VIDE
  const sol = relief ? solDuDesign(relief, consultee ? undefined : modele?.patchs, terrassements, terrain) : null
  return decrireToutes(elements, sol, terrain)
}
