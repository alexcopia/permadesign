import { useState } from 'react'
import { Link } from 'react-router-dom'

import type { Scenario, Terrain } from '../api/client'
import { useCreerScenario, useMe, useScenarios, useTerrains } from '../api/hooks'
import { MenuProfil } from './MenuProfil'
import { PartageModal } from './PartageModal'
import { TerrainCreateModal } from './TerrainCreateModal'

function TerrainCard({ terrain, monTerrain }: { terrain: Terrain; monTerrain: boolean }) {
  const { data: scenarios } = useScenarios(terrain.id)
  const creerScenario = useCreerScenario(terrain.id)
  const [nomScenario, setNomScenario] = useState('')
  const [partage, setPartage] = useState<Scenario | null>(null)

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
            {scenario.visibilite === 'public' && <span className="badge-public">public</span>}
            {monTerrain && (
              <button
                type="button"
                className="lien-partager"
                onClick={() => setPartage(scenario)}
                title="Partager ce scénario"
              >
                Partager
              </button>
            )}
          </li>
        ))}
        {scenarios?.length === 0 && <li className="placeholder">Aucun scénario.</li>}
      </ul>
      {monTerrain && (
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
      )}
      {partage && <PartageModal scenario={partage} onFermer={() => setPartage(null)} />}
    </article>
  )
}

export function HomePage() {
  const { data: me } = useMe()
  const { data: terrains, isLoading } = useTerrains()
  const [modalOuverte, setModalOuverte] = useState(false)

  const mesTerrains = (terrains ?? []).filter((t) => t.owner_id === me?.id)
  const autresTerrains = (terrains ?? []).filter((t) => t.owner_id !== me?.id)

  return (
    <div className="home">
      <header className="home-header">
        <h1>PermaDesign — prototype</h1>
        <span className="flexible" />
        <button type="button" onClick={() => setModalOuverte(true)}>
          Nouveau terrain
        </button>
        <MenuProfil />
      </header>

      {isLoading && <p className="page-message">Chargement…</p>}

      <section className="home-section">
        <h2>Mes terrains</h2>
        {!isLoading && mesTerrains.length === 0 && (
          <p className="placeholder">Aucun terrain pour l’instant — créez-en un.</p>
        )}
        <div className="terrain-grid">
          {mesTerrains.map((terrain) => (
            <TerrainCard key={terrain.id} terrain={terrain} monTerrain />
          ))}
        </div>
      </section>

      {autresTerrains.length > 0 && (
        <section className="home-section">
          <h2>Partagés avec moi &amp; publics</h2>
          <div className="terrain-grid">
            {autresTerrains.map((terrain) => (
              <TerrainCard key={terrain.id} terrain={terrain} monTerrain={false} />
            ))}
          </div>
        </section>
      )}

      {modalOuverte && <TerrainCreateModal onClose={() => setModalOuverte(false)} />}
    </div>
  )
}
