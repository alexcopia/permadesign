import type { ElementScenario, ScenarioDetail } from '../api/client'
import { useTerrain } from '../api/hooks'
import { useBaissieres } from '../canvas/useBaissieres'
import { useRetracerBaissieres } from '../state/generationBaissieres'
import { useRetraceEnCours } from '../state/saisiesEnCours'
import { useUIStore } from '../state/uiStore'
import { BAISSIERE, textePente, textePenteInversee } from '../utils/baissieres'
import { formatterLongueurM } from '../utils/unites'
import { Aide } from './Aide'

// Repères de piquetage et constats d'une baissière, calculés sur le relief.
export function FicheBaissiere({ scenario, element }: { scenario: ScenarioDetail; element: ElementScenario }) {
  const { data: terrain } = useTerrain(scenario.terrain_id)
  const { descriptions, cascades } = useBaissieres(scenario, terrain)
  const setSelection = useUIStore((s) => s.setSelection)
  const b = descriptions.get(element.id)
  if (!b?.reperes) return null
  const cascade = cascades.get(element.id)
  const suivante = cascade?.versId != null ? descriptions.get(cascade.versId) : undefined
  const { reperes } = b
  return (
    <div className="fiche-baissiere">
      <dl>
        <div>
          <dt>Baissière</dt>
          <dd>{reperes.bs}</dd>
        </div>
        <div title="Là où la baissière rentre le plus vers l’amont : fond du vallon, par où l’eau arrive">
          <dt>Point clé</dt>
          <dd>{reperes.kp}</dd>
        </div>
        <div>
          <dt>Extrémité A</dt>
          <dd>{reperes.klA}</dd>
        </div>
        <div>
          <dt>Extrémité B</dt>
          <dd>{reperes.klB}</dd>
        </div>
      </dl>
      <p>{textePente(b)}</p>
      {b.pentesInversees.map((p, i) => (
        <p key={i} className="alerte-pente">
          ⚠ {textePenteInversee(p)}
        </p>
      ))}
      {b.tropPlein && (
        <p>
          Trop-plein en {b.tropPlein === 'A' ? reperes.klA : reperes.klB}
          {suivante?.reperes ? (
            <>
              , vers{' '}
              <button type="button" className="lien-reset" onClick={() => setSelection([suivante.id])}>
                {suivante.reperes.bs}
              </button>
            </>
          ) : (
            cascade && ', sans autre baissière en aval'
          )}
        </p>
      )}
    </div>
  )
}

// Résumé du tracé d'une zone de baissières, et bouton pour le refaire.
export function FicheZoneBaissieres({
  scenario,
  zone,
  peutEditer,
}: {
  scenario: ScenarioDetail
  zone: ElementScenario
  peutEditer: boolean
}) {
  const unites = useUIStore((s) => s.unites)
  const retracer = useRetracerBaissieres(scenario)
  const enCours = useRetraceEnCours(zone.id)
  const { data: terrain } = useTerrain(scenario.terrain_id)
  const signalement = useBaissieres(scenario, terrain).signalements.find((s) => s.zoneId === zone.id)
  const nb = scenario.elements.filter((e) => e.parent_id === zone.id && e.type_catalogue === BAISSIERE).length
  const denivele = Number(zone.attributs?.denivele_m)
  const pente = Number(zone.attributs?.pente_terrain_pct)
  const espacement = Number(zone.attributs?.espacement_m)
  const suitRelief = denivele > 0 && pente > 0
  return (
    <div className="fiche-baissiere">
      <p>
        <strong>
          {nb} baissière{nb > 1 ? 's' : ''}
        </strong>
        {suitRelief
          ? `, environ tous les ${formatterLongueurM(denivele / (pente / 100), unites)} au sol (pente médiane ${pente.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %)`
          : espacement > 0 && `, parallèles, tous les ${formatterLongueurM(espacement, unites)}`}
        <Aide texte="Chaque baissière peut être reprise à la main. Changer le dénivelé, l’espacement ou la pente les retrace ; changer leurs dimensions les met à jour sans les retracer." />
      </p>
      {signalement && <p className="alerte-pente">⚠ {signalement.message}</p>}
      <button
        type="button"
        disabled={!peutEditer || enCours}
        onClick={() => retracer.mutate({ zone })}
        title="Retrace toutes les baissières de la zone sur le relief actuel"
      >
        {enCours ? 'Tracé en cours…' : nb > 0 ? '↻ Régénérer les baissières' : 'Tracer les baissières'}
      </button>
    </div>
  )
}
