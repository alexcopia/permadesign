// Perspectives d'un territoire (spec 15.3), calculées. Comme sur un terrain, un élément
// peut relever de plusieurs vues. Chacune peut être isolée, pour y travailler seule.

import type { Catalogue, ElementScenario, ScenarioDetail } from '../api/client'
import { ZONE_SOL } from '../utils/sols'
import { TERRAIN_INTEGRE } from '../utils/territoire'

export interface PerspectiveTerritoire {
  cle: string
  titre: string
  // Type du catalogue relevant de cette perspective.
  accepte: (slug: string) => boolean
  elements: ElementScenario[]
  vide: string
}

export const KEYLINES = 'keylines'
export const SECTEURS = 'secteurs'

const TYPES_KEYLINES = new Set([
  'baissiere', 'zone_baissieres', 'ligne_niveau', 'zone_pentue', 'fleche_pente', 'franchissement_eau',
])
const TYPES_TRAME = new Set([
  'haie', 'bande_boisee', 'mare_bordure', 'corridor_ecologique', 'reservoir_biodiversite', 'mare', 'ruisseau', 'source',
])
const TYPES_EAU = new Set([
  'franchissement_eau', 'mare', 'mare_bordure', 'fosse', 'noue', 'canal', 'source', 'ruisseau', 'retenue_collinaire',
])
const TYPES_LIGNES = new Set(['voie', 'chemin', 'limite'])

// Lieux qui échangent des ressources ; cette vue liste des flux, pas des éléments.
export const ECHANGES = 'echanges'

type Definition = Omit<PerspectiveTerritoire, 'elements'>

function definir(catalogue: Catalogue): Definition[] {
  const types = new Map(catalogue.types.map((t) => [t.slug, t]))
  const categorie = (slug: string, c: string) => types.get(slug)?.categories_menu.includes(c) ?? false
  const nature = (slug: string) => types.get(slug)?.est_zone
  const definitions: Definition[] = [
    { cle: 'terrains', titre: 'Terrains', accepte: (s) => s === TERRAIN_INTEGRE, vide: 'Aucun terrain intégré.' },
    {
      cle: KEYLINES,
      titre: 'Keylines et baissières',
      accepte: (s) => TYPES_KEYLINES.has(s),
      vide: 'Aucune baissière : isolez cette perspective (◎) pour les tracer.',
    },
    {
      cle: 'eau',
      titre: 'Eau et franchissements',
      accepte: (s) => TYPES_EAU.has(s),
      vide: 'Aucun ouvrage ni franchissement d’eau.',
    },
    {
      cle: 'continuites',
      titre: 'Trame verte et bleue',
      accepte: (s) => TYPES_TRAME.has(s),
      vide: 'Aucune continuité écologique.',
    },
    {
      cle: SECTEURS,
      titre: 'Secteurs et risques',
      accepte: (s) => nature(s) === 'secteur' || s === 'grand_batiment',
      vide: 'Aucun secteur.',
    },
    { cle: 'communs', titre: 'Communs', accepte: (s) => categorie(s, 'communs'), vide: 'Aucune infrastructure partagée.' },
    { cle: 'poles', titre: 'Pôles', accepte: (s) => nature(s) === 'pole', vide: 'Aucun pôle.' },
    { cle: 'voies', titre: 'Voies et limites', accepte: (s) => TYPES_LIGNES.has(s), vide: 'Aucune voie ni limite.' },
  ]
  const connus = (s: string) => s === ZONE_SOL || definitions.some((d) => d.accepte(s))
  return [...definitions, { cle: 'autres', titre: 'Autres', accepte: (s) => !connus(s), vide: 'Aucun autre élément.' }]
}

export function perspectivesTerritoire(scenario: ScenarioDetail, catalogue: Catalogue): PerspectiveTerritoire[] {
  return definir(catalogue).map((d) => ({
    ...d,
    elements: scenario.elements.filter((e) => !e.provenance && d.accepte(e.type_catalogue)),
  }))
}

// Types montrés, et proposés à la construction, quand la perspective est isolée.
export function filtrePerspective(cle: string, catalogue: Catalogue): (slug: string) => boolean {
  const definitions = definir(catalogue)
  const accepte = (c: string, slug: string) => definitions.find((d) => d.cle === c)?.accepte(slug) ?? false
  if (cle === ECHANGES) return (slug) => accepte('communs', slug) || accepte('poles', slug)
  return (slug) => accepte(cle, slug)
}

// Seuls les éléments de la perspective restent affichés, avec les terrains pour repère.
export function isoler(scenario: ScenarioDetail, cle: string, accepte: (slug: string) => boolean): ScenarioDetail {
  const garde = (e: ElementScenario) => e.type_catalogue === TERRAIN_INTEGRE || accepte(e.type_catalogue)
  return {
    ...scenario,
    elements: scenario.elements.map((e) => (!e.visible || garde(e) ? e : { ...e, visible: false })),
    flux: cle === ECHANGES ? scenario.flux : scenario.flux.map((f) => ({ ...f, visible: false })),
  }
}
