import { useEffect, useRef, useState } from 'react'

import { api, type Indicateurs, type ScenarioDetail } from '../api/client'
import { useUIStore } from '../state/uiStore'
import { formatterSurfaceM2 } from '../utils/unites'

// Tableau de bord des indicateurs légers (spec 12.16) : appel debounce avec
// état complet, séquencement numéroté — une réponse dont le numéro est
// inférieur au dernier affiché est ignorée (spec 11).

export function DashboardPanel({ scenario }: { scenario: ScenarioDetail }) {
  const unites = useUIStore((s) => s.unites)
  const [indicateurs, setIndicateurs] = useState<Indicateurs | null>(null)
  const [enCours, setEnCours] = useState(false)
  const sequenceRef = useRef(0)
  const derniereAfficheeRef = useRef(-1)

  useEffect(() => {
    setEnCours(true)
    const minuterie = setTimeout(async () => {
      const sequence = ++sequenceRef.current
      try {
        const resultat = await api.indicateurs(scenario.id, sequence)
        if (resultat.sequence > derniereAfficheeRef.current) {
          derniereAfficheeRef.current = resultat.sequence
          setIndicateurs(resultat)
        }
      } finally {
        setEnCours(false)
      }
    }, 700)
    return () => clearTimeout(minuterie)
    // Re-déclenché à chaque modification substantielle du scénario.
  }, [scenario])

  return (
    <div>
      <h2>Indicateurs légers</h2>
      {indicateurs === null ? (
        <p className="placeholder">Calcul en cours…</p>
      ) : (
        <dl className="indicateurs">
          <div>
            <dt>Financier</dt>
            <dd>{indicateurs.financier.toLocaleString('fr-FR')} €</dd>
          </div>
          <div>
            <dt>Écologique</dt>
            <dd>
              <span className={`note note-${indicateurs.ecologique}`}>{indicateurs.ecologique}</span>
            </dd>
          </div>
          <div>
            <dt>Autonomie</dt>
            <dd>{Math.round(indicateurs.autonomie * 100)} %</dd>
          </div>
          <div>
            <dt>Temps de travail</dt>
            <dd>{indicateurs.temps_travail_h_an.toLocaleString('fr-FR')} h/an</dd>
          </div>
          <div>
            <dt>Rendement agrégé</dt>
            <dd>{indicateurs.rendement_kg_an.toLocaleString('fr-FR')} kg/an</dd>
          </div>
        </dl>
      )}
      {indicateurs && (
        <p className="hint">
          Modèle {indicateurs.modele} v{indicateurs.version}
          {enCours ? ' · recalcul…' : ''}
        </p>
      )}
      <p className="hint">
        Surface de référence :{' '}
        {formatterSurfaceM2(
          scenario.elements.length > 0 ? 24 * 24 * 0.16 : 0,
          unites,
        )}{' '}
        (grille 24×24)
      </p>
    </div>
  )
}
