import type { ScenarioDetail, SignalementScenario } from '../api/client'
import { useResoudreSignalement } from '../api/hooks'
import { useUIStore } from '../state/uiStore'

// Panneau centralisé des signalements (spec 12.6) : aucun ne bloque, la
// proposition reste disponible tant qu'elle n'est pas traitée.

export function SignalementsPanel({
  scenario,
  signalements,
}: {
  scenario: ScenarioDetail
  signalements: SignalementScenario[]
}) {
  const resoudre = useResoudreSignalement(scenario.id)
  const setSelection = useUIStore((s) => s.setSelection)

  const enAttente = signalements.filter((s) => s.statut === 'en_attente')
  const traites = signalements.filter((s) => s.statut !== 'en_attente')

  const rendre = (signalement: SignalementScenario) => (
    <li key={signalement.id} className={`signalement ${signalement.statut}`}>
      <p>
        <span className="badge-icone">⚠</span> {signalement.message}
      </p>
      {signalement.type === 'chevauchement_zones' &&
        signalement.proposition.numero_propose != null && (
          <p className="hint">
            Proposition : zone intermédiaire {String(signalement.proposition.numero_propose)}
            {' '}(découpe par intersection et différence).
          </p>
        )}
      {signalement.element_id != null && (
        <button type="button" onClick={() => setSelection([signalement.element_id!])}>
          Voir l'élément
        </button>
      )}
      {signalement.statut === 'en_attente' && (
        <div className="signalement-actions">
          <button
            type="button"
            className="primaire"
            onClick={() => resoudre.mutate({ id: signalement.id, action: 'appliquer' })}
          >
            Appliquer la proposition
          </button>
          <button
            type="button"
            onClick={() => resoudre.mutate({ id: signalement.id, action: 'ignorer' })}
          >
            Ignorer
          </button>
        </div>
      )}
      {signalement.statut !== 'en_attente' && <p className="hint">Statut : {signalement.statut}</p>}
    </li>
  )

  return (
    <div>
      <h2>Signalements</h2>
      {enAttente.length === 0 && <p className="placeholder">Aucun signalement en attente.</p>}
      <ul className="signalements-liste">{enAttente.map(rendre)}</ul>
      {traites.length > 0 && (
        <>
          <h3>Traités</h3>
          <ul className="signalements-liste">{traites.map(rendre)}</ul>
        </>
      )}
    </div>
  )
}
