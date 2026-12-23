import { Fragment } from 'react'

import type { ScenarioDetail, SignalementScenario, SolutionChevauchement } from '../api/client'
import { useResoudreSignalement } from '../api/hooks'
import { useUIStore } from '../state/uiStore'
import type { SignalementBaissieres } from '../utils/signalementsBaissieres'

// Baissières citées dans un signalement de zone.
const CITEES_MAX = 6

const AIDES_SOLUTIONS: Record<SolutionChevauchement, string> = {
  soustraire: "La partie recouverte est retirée de la grande zone ; l'autre ne change pas",
  abouter: 'Chaque zone perd la moitié du chevauchement : elles se touchent sans se recouvrir',
  intermediaire: "La partie commune devient une zone, au numéro moyen, retirée des deux autres",
}

// Panneau centralisé des signalements (spec 12.6) : aucun ne bloque, la
// proposition reste disponible tant qu'elle n'est pas traitée.

export function SignalementsPanel({
  scenario,
  signalements,
  baissieres,
}: {
  scenario: ScenarioDetail
  signalements: SignalementScenario[]
  baissieres: SignalementBaissieres[]
}) {
  const resoudre = useResoudreSignalement(scenario.id)
  const setSelection = useUIStore((s) => s.setSelection)

  const enAttente = signalements.filter((s) => s.statut === 'en_attente')
  const traites = signalements.filter((s) => s.statut !== 'en_attente')

  const nomZone = (id: unknown) => scenario.elements.find((e) => e.id === id)?.nom ?? `zone ${id}`

  const zoneInterieure = ({ proposition, zone_englobante_id }: SignalementScenario) =>
    proposition.zone_a_id === zone_englobante_id ? proposition.zone_b_id : proposition.zone_a_id

  const libelleSolution = (solution: SolutionChevauchement, s: SignalementScenario) => {
    if (solution === 'soustraire') return `Soustraire « ${nomZone(zoneInterieure(s))} » de « ${nomZone(s.zone_englobante_id)} »`
    if (solution === 'abouter') return 'Abouter les deux zones'
    const numero = s.proposition.numero_propose
    return numero == null ? 'Créer une zone intermédiaire' : `Créer une zone intermédiaire ${Number(numero).toLocaleString('fr-FR')}`
  }

  const explication = (s: SignalementScenario) => {
    const { type, statut, solutions } = s
    if (type !== 'chevauchement_zones' || statut !== 'en_attente') return null
    if (solutions.length === 0) return 'Ces zones ne se chevauchent plus.'
    if (solutions.includes('soustraire')) {
      return `« ${nomZone(zoneInterieure(s))} » est à l'intérieur de « ${nomZone(s.zone_englobante_id)} ».`
    }
    return solutions.includes('abouter')
      ? null
      : 'Ces zones se croisent : les abouter les couperait en morceaux.'
  }

  const rendre = (signalement: SignalementScenario) => {
    const expliquer = explication(signalement)
    return (
      <li key={signalement.id} className={`signalement ${signalement.statut}`}>
        <p>
          <span className="badge-icone">⚠</span> {signalement.message}
        </p>
        {expliquer && <p className="hint">{expliquer}</p>}
        {signalement.element_id != null && (
          <button type="button" onClick={() => setSelection([signalement.element_id!])}>
            Voir l'élément
          </button>
        )}
        {signalement.statut === 'en_attente' && (
          <div className="signalement-actions">
            {signalement.type === 'chevauchement_zones' ? (
              signalement.solutions.map((solution) => (
                <button
                  key={solution}
                  type="button"
                  className="primaire"
                  title={AIDES_SOLUTIONS[solution]}
                  disabled={resoudre.isPending}
                  onClick={() => resoudre.mutate({ id: signalement.id, action: 'appliquer', solution })}
                >
                  {libelleSolution(solution, signalement)}
                </button>
              ))
            ) : (
              <button
                type="button"
                className="primaire"
                onClick={() => resoudre.mutate({ id: signalement.id, action: 'appliquer' })}
              >
                Appliquer la proposition
              </button>
            )}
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
  }

  return (
    <div>
      <h2>Signalements</h2>
      {enAttente.length + baissieres.length === 0 && <p className="placeholder">Aucun signalement en attente.</p>}
      <ul className="signalements-liste">
        {baissieres.map((s) => (
          <li key={`baissieres-${s.zoneId}`} className="signalement en_attente">
            <p>
              <span className="badge-icone">⚠</span> {s.message}
            </p>
            <p className="hint">
              {s.baissieres.slice(0, CITEES_MAX).map((b, i) => (
                <Fragment key={b.id}>
                  {i > 0 && ', '}
                  <button type="button" className="lien-reset" onClick={() => setSelection([b.id])}>
                    {b.nom}
                  </button>
                </Fragment>
              ))}
              {s.baissieres.length > CITEES_MAX && ` et ${s.baissieres.length - CITEES_MAX} de plus`}
            </p>
            {s.zoneId !== null && (
              <button
                type="button"
                title="Sa fiche permet de régénérer les baissières sur le relief actuel"
                onClick={() => setSelection([s.zoneId!])}
              >
                Voir la zone
              </button>
            )}
          </li>
        ))}
        {enAttente.map(rendre)}
      </ul>
      {traites.length > 0 && (
        <>
          <h3>Traités</h3>
          <ul className="signalements-liste">{traites.map(rendre)}</ul>
        </>
      )}
    </div>
  )
}
