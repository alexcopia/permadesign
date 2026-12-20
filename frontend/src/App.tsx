import { lazy, Suspense, useEffect } from 'react'
import { Route, Routes } from 'react-router-dom'

import { useMe } from './api/hooks'
import { getToken } from './api/token'
import { HomePage } from './components/HomePage'
import { LoginPage } from './components/LoginPage'
import { ScenarioPage } from './components/ScenarioPage'
import { TerrainPage } from './components/TerrainPage'
import { useUIStore } from './state/uiStore'

// Vue 3D des limites du terrain, chargée à la demande (Three.js).
const LimitesTerrainPage = lazy(() =>
  import('./carte3d/LimitesTerrainPage').then((m) => ({ default: m.LimitesTerrainPage })),
)

export default function App() {
  const aJeton = getToken() !== null
  const { data: me, isLoading } = useMe()

  // Hydrate la préférence d'unités depuis les paramètres du compte.
  useEffect(() => {
    const unites = (me?.parametres as { unites?: string } | undefined)?.unites
    if (unites === 'metrique' || unites === 'imperial') {
      useUIStore.getState().setUnites(unites)
    }
  }, [me])

  if (aJeton && isLoading) return <p className="page-message">Chargement…</p>
  if (!me) return <LoginPage />

  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/terrains/:terrainId" element={<TerrainPage />} />
      <Route path="/scenarios/:scenarioId" element={<ScenarioPage />} />
      <Route path="/scenarios/:scenarioId/versions/:versionId" element={<ScenarioPage />} />
      <Route
        path="/terrains/:terrainId/limites"
        element={
          <Suspense fallback={<p className="page-message">Chargement…</p>}>
            <LimitesTerrainPage />
          </Suspense>
        }
      />
    </Routes>
  )
}
