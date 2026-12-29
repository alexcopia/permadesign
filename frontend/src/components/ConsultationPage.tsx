import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'

import { ErreurApi } from '../api/client'
import { useCatalogue, useScenarioVersion, useTerrain } from '../api/hooks'
import { setVisite } from '../api/token'
import { applicationParId } from '../cadre/applications'
import { IsoCanvas } from '../canvas/IsoCanvas'
import { useCalqueSols } from '../state/calqueSols'
import { useUIStore } from '../state/uiStore'
import { appliquerCalqueSols } from '../utils/sols'

const Carte3D = lazy(() => import('../carte3d/Carte3D').then((m) => ({ default: m.Carte3D })))

const LECTURE = 'Vous consultez ce design en lecture.'
const sansEffet = () => undefined

// Le design qu'un designer montre à son client, ouvert par le lien de l'ERP, sans compte
// (api/lienLecture.ts) : la carte, et rien de ce qui sert à la dessiner.
export function ConsultationPage({ jeton, scenarioId, versionId }: { jeton: string; scenarioId: number; versionId: number }) {
  const [client] = useState(() => {
    setVisite(jeton)
    useUIStore.setState({
      panneauxMasques: true, // la fiche d'un élément s'affiche au survol
      afficherAlertes: false,
      afficherCommentaires: false,
      afficherRessources: false,
      vueGeometrie: 'esquisse',
    })
    // À part : rien de la session d'un autre compte ne s'y mêle.
    return new QueryClient({ defaultOptions: { queries: { retry: false } } })
  })
  useEffect(() => {
    setVisite(jeton)
    return () => setVisite(null)
  }, [jeton])
  return (
    <QueryClientProvider client={client}>
      <Consultation scenarioId={scenarioId} versionId={versionId} />
    </QueryClientProvider>
  )
}

function Consultation({ scenarioId, versionId }: { scenarioId: number; versionId: number }) {
  const { data: serveur, error } = useScenarioVersion(scenarioId, versionId)
  const { data: catalogue } = useCatalogue()
  const { data: terrain } = useTerrain(serveur?.terrain_id ?? 0, serveur != null)
  const moteur3D = useUIStore((s) => s.moteur3D)
  const { affiche: solsAffiches } = useCalqueSols(serveur)
  const scenario = useMemo(() => serveur && appliquerCalqueSols(serveur, solsAffiches), [serveur, solsAffiches])
  const app = applicationParId('permadesign')
  const version = scenario?.version_consultee

  return (
    <div className="scenario-layout">
      <header className="barre-app">
        <span className="barre-app-marque">
          <span className="barre-app-logo" style={{ background: app.couleur }}>
            <app.Icone />
          </span>
          <span className="barre-app-noms">
            <span className="barre-app-suite">Permacopia</span>
            <strong className="barre-app-outil">{app.nom}</strong>
          </span>
        </span>
        {scenario && (
          <div className="fil-ariane">
            <span className="fil-ariane-etape extensible">
              {terrain ? `${terrain.nom} · ` : ''}
              {scenario.nom}
            </span>
          </div>
        )}
        <div className="barre-app-centre" />
        {/* Rechargement complet : on quitte la consultation. */}
        <a href="/" className="barre-app-lien">
          Se connecter
        </a>
      </header>
      {version && (
        <div className="bandeau-version" role="status">
          <span className="version-badge">v{version.version}</span>
          Design du {new Date(version.cree_le).toLocaleDateString('fr-FR', { dateStyle: 'long' })}, en lecture seule.
          Survolez un élément pour voir sa fiche.
        </div>
      )}
      {error ? (
        <p className="page-message">
          {error instanceof ErreurApi && error.statut < 500
            ? 'Ce lien n’est plus valable. Demandez-en un nouveau à votre designer.'
            : 'Le design ne se charge pas. Réessayez dans un instant.'}
        </p>
      ) : !scenario || !catalogue ? (
        <p className="page-message">Chargement…</p>
      ) : (
        <div className="scenario-body">
          <div className="scene-centrale">
            <div className="scene-carte">
              {moteur3D ? (
                <Suspense fallback={<div className="canvas-wrapper" />}>
                  <Carte3D
                    scenario={scenario}
                    catalogue={catalogue}
                    onExtremitesFlux={sansEffet}
                    editable={false}
                    raisonLecture={LECTURE}
                  />
                </Suspense>
              ) : (
                <IsoCanvas
                  scenario={scenario}
                  catalogue={catalogue}
                  signalements={[]}
                  onExtremitesFlux={sansEffet}
                  editable={false}
                  raisonLecture={LECTURE}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
