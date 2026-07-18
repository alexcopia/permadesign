import { useState } from 'react'
import { Link } from 'react-router-dom'

import type { Terrain } from '../api/client'
import { useCreerScenario, useScenarios, useTerrains } from '../api/hooks'
import { TerrainCreateModal } from './TerrainCreateModal'

function TerrainCard({ terrain }: { terrain: Terrain }) {
  const { data: scenarios } = useScenarios(terrain.id)
  const creerScenario = useCreerScenario(terrain.id)
  const [nomScenario, setNomScenario] = useState('')

  return (
    <article className="terrain-card">
      <h3>{terrain.nom}</h3>
      <p className="coords">
        {terrain.ancrage_lat.toFixed(4)}, {terrain.ancrage_lon.toFixed(4)} · cellule{' '}
        {terrain.taille_cellule_m} m
      </p>
      <ul className="scenario-list">
        {(scenarios ?? []).map((scenario) => (
          <li key={scenario.id}>
            <Link to={`/scenarios/${scenario.id}`}>{scenario.nom}</Link>
          </li>
        ))}
        {scenarios?.length === 0 && <li className="placeholder">Aucun scénario.</li>}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (nomScenario.trim()) {
            creerScenario.mutate(nomScenario.trim(), { onSuccess: () => setNomScenario('') })
          }
        }}
      >
        <input
          value={nomScenario}
          onChange={(e) => setNomScenario(e.target.value)}
          placeholder="Nom du nouveau scénario"
        />
        <button type="submit" disabled={!nomScenario.trim() || creerScenario.isPending}>
          Créer un scénario
        </button>
      </form>
    </article>
  )
}

export function HomePage() {
  const { data: terrains, isLoading } = useTerrains()
  const [modalOuverte, setModalOuverte] = useState(false)

  return (
    <div className="home">
      <header className="home-header">
        <h1>PermaDesign — prototype</h1>
        <button type="button" onClick={() => setModalOuverte(true)}>
          Nouveau terrain
        </button>
      </header>
      {isLoading && <p className="page-message">Chargement…</p>}
      <div className="terrain-grid">
        {(terrains ?? []).map((terrain) => (
          <TerrainCard key={terrain.id} terrain={terrain} />
        ))}
      </div>
      {modalOuverte && <TerrainCreateModal onClose={() => setModalOuverte(false)} />}
    </div>
  )
}
