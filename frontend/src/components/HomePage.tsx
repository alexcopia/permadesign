import { useState } from 'react'
import { Link } from 'react-router-dom'

import type { Scenario, Terrain } from '../api/client'
import {
  useCreerScenario,
  useDefinirScenarioReference,
  useMe,
  useScenarios,
  useTerrains,
} from '../api/hooks'
import { useUIStore } from '../state/uiStore'
import { MenuApplications } from './MenuApplications'
import { MenuProfil } from './MenuProfil'
import { PartageModal } from './PartageModal'
import { TerrainCreateModal } from './TerrainCreateModal'

function TerrainCard({ terrain, monTerrain }: { terrain: Terrain; monTerrain: boolean }) {
  const { data: scenarios } = useScenarios(terrain.id)
  const creerScenario = useCreerScenario(terrain.id)
  const definirReference = useDefinirScenarioReference()
  const [nomScenario, setNomScenario] = useState('')
  const [partage, setPartage] = useState<Scenario | null>(null)

  return (
    <article className="terrain-card">
      <h3>{terrain.nom}</h3>
      <p className="coords">
        {terrain.ancrage_lat.toFixed(4)}, {terrain.ancrage_lon.toFixed(4)} · cellule{' '}
        {terrain.taille_cellule_m} m
        {monTerrain && (
          <Link
            to={`/terrains/${terrain.id}/limites`}
            className="lien-partager"
            title="Ajuster le contour de la parcelle sur le relief réel (propriétaire)"
          >
            Limites du terrain
          </Link>
        )}
      </p>
      <ul className="scenario-list">
        {(scenarios ?? []).map((scenario) => (
          <li key={scenario.id}>
            <Link to={`/scenarios/${scenario.id}`}>{scenario.nom}</Link>
            {scenario.visibilite === 'public' && <span className="badge-public">public</span>}
            {scenario.est_reference && (
              <span className="badge-reference" title="Scénario de référence : le seul exporté vers l’ERP">
                référence
              </span>
            )}
            {monTerrain && !scenario.est_reference && (
              <button
                type="button"
                className="lien-partager"
                onClick={() => definirReference.mutate(scenario.id)}
                title="En faire le scénario de référence du terrain (le seul exporté vers l’ERP)"
              >
                Définir comme référence
              </button>
            )}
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
  const basculerPanneaux = useUIStore((s) => s.basculerPanneaux)

  const mesTerrains = (terrains ?? []).filter((t) => t.owner_id === me?.id)
  const autresTerrains = (terrains ?? []).filter((t) => t.owner_id !== me?.id)

  return (
    <>
      {/* Même bandeau que la page scénario, réduit aux commandes globales :
          accueil, hamburger, lanceur d'applications, profil. */}
      <header className="scenario-header">
        <button
          type="button"
          className="btn-icone"
          onClick={basculerPanneaux}
          title="Menu"
        >
          ☰
        </button>
        <Link to="/" className="btn-icone btn-accueil" title="Accueil" aria-label="Accueil">
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
            <path
              d="M3 9.5 10 3.5l7 6M5 8.5V16h10V8.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </Link>
        <strong className="app-titre">PermaDesign</strong>
        <span className="flexible" />
        <MenuApplications />
        <MenuProfil />
      </header>

      <div className="home">
        {isLoading && <p className="page-message">Chargement…</p>}

        <section className="home-section">
          <div className="home-section-tete">
            <h2>Mes terrains</h2>
            <button type="button" onClick={() => setModalOuverte(true)}>
              Nouveau terrain
            </button>
          </div>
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
    </>
  )
}
