import { lazy, Suspense, useEffect } from 'react'
import { Route, Routes, useMatch, useParams } from 'react-router-dom'

import { useMe, useScenarioVersion } from './api/hooks'
import { jetonDuLien } from './api/lienLecture'
import { getToken } from './api/token'
import { ConsultationPage } from './components/ConsultationPage'
import { HomePage } from './components/HomePage'
import { LoginPage } from './components/LoginPage'
import { ScenarioPage } from './components/ScenarioPage'
import { TerrainPage } from './components/TerrainPage'
import { useUIStore } from './state/uiStore'

// Vue 3D des limites du terrain, chargée à la demande (Three.js).
const LimitesTerrainPage = lazy(() =>
  import('./carte3d/LimitesTerrainPage').then((m) => ({ default: m.LimitesTerrainPage })),
)

const VERSION = '/scenarios/:scenarioId/versions/:versionId'

// Version ouverte par le lien de l'ERP : la page de travail pour qui a accès au scénario,
// sinon la consultation.
function VersionPage({ jeton }: { jeton: string | null }) {
  const { scenarioId, versionId } = useParams()
  const [scenario, version] = [Number(scenarioId), Number(versionId)]
  const { isLoading, error } = useScenarioVersion(scenario, jeton ? version : null)
  if (!jeton) return <ScenarioPage />
  if (isLoading) return <p className="page-message">Chargement…</p>
  if (error) return <ConsultationPage key={jeton} jeton={jeton} scenarioId={scenario} versionId={version} />
  return <ScenarioPage />
}

export default function App() {
  const aJeton = getToken() !== null
  const { data: me, isLoading } = useMe()
  const version = useMatch(VERSION)
  const jeton = version && jetonDuLien(version.pathname, sessionStorage)

  // Hydrate la préférence d'unités depuis les paramètres du compte.
  useEffect(() => {
    const unites = (me?.parametres as { unites?: string } | undefined)?.unites
    if (unites === 'metrique' || unites === 'imperial') {
      useUIStore.getState().setUnites(unites)
    }
  }, [me])

  if (aJeton && isLoading) return <p className="page-message">Chargement…</p>
  if (!me) {
    if (!version || !jeton) return <LoginPage />
    const { scenarioId, versionId } = version.params
    return <ConsultationPage key={jeton} jeton={jeton} scenarioId={Number(scenarioId)} versionId={Number(versionId)} />
  }

  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/terrains/:terrainId" element={<TerrainPage />} />
      <Route path="/scenarios/:scenarioId" element={<ScenarioPage />} />
      <Route path={VERSION} element={<VersionPage jeton={jeton} />} />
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
