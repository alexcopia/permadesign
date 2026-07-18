import type { components } from '../types/api'

export type Terrain = components['schemas']['TerrainOut']
export type TerrainCreate = components['schemas']['TerrainCreate']
export type Scenario = components['schemas']['ScenarioOut']
export type ScenarioDetail = components['schemas']['ScenarioDetailOut']
export type ElementScenario = components['schemas']['ElementOut']
export type ElementCreate = components['schemas']['ElementCreate']
export type ElementUpdate = components['schemas']['ElementUpdate']
export type Geometrie = ElementScenario['geometrie']
export type TypeCatalogue = ElementScenario['type_catalogue']
export type PrimitiveGeometrique = ElementScenario['primitive_geometrique']
export type ResultatGeocodage = components['schemas']['ResultatGeocodage']
export type EvaluationPreview = components['schemas']['EvaluationPreview']

const BASE = '/api'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!response.ok) {
    const corps = await response.json().catch(() => null)
    throw new Error(corps?.detail ?? `Erreur API ${response.status}`)
  }
  if (response.status === 204) return undefined as T
  return response.json()
}

export const api = {
  listerTerrains: () => request<Terrain[]>('/terrains'),
  creerTerrain: (data: TerrainCreate) =>
    request<Terrain>('/terrains', { method: 'POST', body: JSON.stringify(data) }),
  obtenirTerrain: (terrainId: number) => request<Terrain>(`/terrains/${terrainId}`),

  listerScenarios: (terrainId: number) =>
    request<Scenario[]>(`/terrains/${terrainId}/scenarios`),
  creerScenario: (terrainId: number, nom: string) =>
    request<Scenario>(`/terrains/${terrainId}/scenarios`, {
      method: 'POST',
      body: JSON.stringify({ nom }),
    }),
  obtenirScenario: (scenarioId: number) =>
    request<ScenarioDetail>(`/scenarios/${scenarioId}`),

  creerElement: (scenarioId: number, data: ElementCreate) =>
    request<ElementScenario>(`/scenarios/${scenarioId}/elements`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  modifierElement: (elementId: number, data: ElementUpdate) =>
    request<ElementScenario>(`/elements/${elementId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  supprimerElement: (elementId: number) =>
    request<void>(`/elements/${elementId}`, { method: 'DELETE' }),

  geocoder: (q: string) =>
    request<ResultatGeocodage[]>(`/geocode?q=${encodeURIComponent(q)}`),
  apercuEvaluation: (scenarioId: number) =>
    request<EvaluationPreview>(`/scenarios/${scenarioId}/evaluation-preview`),
}
