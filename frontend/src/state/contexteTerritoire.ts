// Terrain ouvert depuis un territoire : l'URL le retient (`?territoire=…&depuis=…`),
// d'un écran du terrain à l'autre, pour le fil d'Ariane et le retour à la carte.

import { createElement } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import type { ElementScenario, ScenarioDetail, Terrain } from '../api/client'
import { useMe, useTerrain } from '../api/hooks'
import type { EtapeFil } from '../cadre/BarreApplication'
import { LibelleTerrain } from '../components/LibelleTerrain'
import { urlVue } from '../components/menuTerrains'
import { estTerritoire, terrainRepresente } from '../utils/territoire'

const identifiant = (valeur: string | null) => (valeur && /^\d+$/.test(valeur) ? Number(valeur) : null)

export const suffixeTerritoire = (territoireId: number, scenarioId: number | null): string =>
  `?territoire=${territoireId}${scenarioId != null ? `&depuis=${scenarioId}` : ''}`

// À ajouter aux liens entre les écrans d'un même terrain ; vide hors d'un territoire.
export function useSuffixeTerritoire(): string {
  const [params] = useSearchParams()
  const territoire = identifiant(params.get('territoire'))
  return territoire == null ? '' : suffixeTerritoire(territoire, identifiant(params.get('depuis')))
}

// Début du fil d'Ariane d'un terrain (ou d'un territoire), jusqu'à lui exclu.
export function useFilTerrain(terrain: Terrain | undefined): EtapeFil[] {
  const [params] = useSearchParams()
  const { data: me } = useMe()
  const territoireId = identifiant(params.get('territoire'))
  const depuis = identifiant(params.get('depuis'))
  const { data: territoire } = useTerrain(territoireId ?? 0, territoireId != null)
  const mien = (t: Terrain | undefined) => t != null && t.owner_id === me?.id

  if (estTerritoire(terrain)) {
    return [{ libelle: mien(terrain) ? 'Mes territoires' : 'Territoires', vers: urlVue('territoires') }]
  }
  if (!estTerritoire(territoire)) {
    return [{ libelle: mien(terrain) ? 'Mes terrains' : 'Terrains', vers: urlVue(mien(terrain) ? 'mes' : 'tous') }]
  }
  return [
    { libelle: mien(territoire) ? 'Mes territoires' : 'Territoires', vers: urlVue('territoires') },
    {
      libelle: createElement(LibelleTerrain, { terrain: territoire }),
      vers: depuis != null ? `/scenarios/${depuis}` : `/terrains/${territoireId}`,
      titre: `Revenir au territoire « ${territoire?.nom} »`,
      extensible: true,
    },
  ]
}

// Ouvre un terrain depuis la carte du territoire, en gardant le chemin du retour.
export function useOuvrirTerrain(scenario: ScenarioDetail | undefined) {
  const navigate = useNavigate()
  return (element: ElementScenario) =>
    scenario &&
    navigate(`/terrains/${terrainRepresente(element)}${suffixeTerritoire(scenario.terrain_id, scenario.id)}`)
}
