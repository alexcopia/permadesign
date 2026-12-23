// Territoire (spec 15) : un terrain d'échelle « territoire », qui en intègre d'autres
// sous forme de boîtes grises. Règles communes aux cartes 2D et 3D et aux panneaux.

import type { ElementScenario, ScenarioDetail, Terrain, TypeCatalogue } from '../api/client'
import { RAISON_SOL, ZONE_SOL } from './sols'

export type Echelle = Terrain['echelle']
export const TERRAIN_INTEGRE = 'terrain_integre'

export const estTerritoire = (terrain: Pick<Terrain, 'echelle'> | undefined): boolean =>
  terrain?.echelle === 'territoire'

export const posableA = (type: Pick<TypeCatalogue, 'echelles'>, echelle: Echelle): boolean =>
  type.echelles.includes(echelle)

// Zones dont la couleur dit la nature : elles n'ont pas d'apparence propre.
const NATURES_CONTEXTE = ['terrain', 'pole', 'secteur']
export const estContexte = (type: Pick<TypeCatalogue, 'est_zone'> | undefined): boolean =>
  NATURES_CONTEXTE.includes(type?.est_zone ?? '')

// Ce que l'on touche ou que l'on pose : assez pour savoir s'il se modifie ici.
export type Cible = Pick<ElementScenario, 'type_catalogue'> & Partial<Pick<ElementScenario, 'provenance'>>

const RAISON_TERRAIN =
  'Terrain intégré : ses limites se modifient sur sa propre fiche. Pour le retirer du territoire, passez par sa fiche Élément.'

const raisonAssocie = ({ echelle, code, nom }: NonNullable<ElementScenario['provenance']>): string =>
  echelle === 'territoire'
    ? `Élément du territoire « ${nom} » : il se modifie depuis le territoire.`
    : `Élément du terrain ${code} « ${nom} » : il se modifie depuis ce terrain.`

// Pourquoi l'élément ne se modifie pas sur cette carte, stylo tenu ou non ; null sinon.
export function raisonProtection(cible: Cible, solsModifiables: boolean): string | null {
  if (cible.provenance) return raisonAssocie(cible.provenance)
  if (cible.type_catalogue === TERRAIN_INTEGRE) return RAISON_TERRAIN
  return cible.type_catalogue === ZONE_SOL && !solsModifiables ? RAISON_SOL : null
}

// Éléments d'une autre carte (ids négatifs) : montrés ou masqués ensemble, jamais
// enregistrés avec le scénario.
export function ajouterAssocies(
  scenario: ScenarioDetail,
  associes: ElementScenario[] | undefined,
  affiches: boolean,
): ScenarioDetail {
  if (!associes?.length) return scenario
  const calque = affiches ? associes : associes.map((e) => ({ ...e, visible: false }))
  return { ...scenario, elements: [...scenario.elements, ...calque] }
}

export const propres = (elements: ElementScenario[]): ElementScenario[] =>
  elements.some((e) => e.provenance) ? elements.filter((e) => !e.provenance) : elements

// Terrain représenté par une boîte.
export const terrainRepresente = (e: ElementScenario): number => Number(e.attributs?.terrain_id)

// Nom du terrain dans sa boîte, ou son code s'il n'y tient pas.
const PX_PAR_CARACTERE = 7.5
export function etiquetteTerrain(e: ElementScenario, largeurPx: number): string {
  const nom = e.nom ?? ''
  return nom.length * PX_PAR_CARACTERE <= largeurPx * 1.5 ? nom : String(e.attributs?.code ?? nom)
}
