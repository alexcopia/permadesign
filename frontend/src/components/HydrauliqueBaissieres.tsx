import type { ReactNode } from 'react'

import type { ElementScenario, ScenarioDetail } from '../api/client'
import { useHydraulique } from '../api/hooks'
import { useUIStore } from '../state/uiStore'
import { BAISSIERE, nomAffiche } from '../utils/baissieres'
import {
  aideCouvertures,
  aideSols,
  bilanZone,
  formaterDebit,
  formaterVolume,
  LIBELLES_PLUIE,
  partRetenue,
  texteCouvertures,
  texteSols,
  texteSurface,
  valeurRetenue,
  verdict,
} from '../utils/hydraulique'
import { formatterLongueurM } from '../utils/unites'
import { Aide } from './Aide'

const nombre = (v: number, decimales = 0) => v.toLocaleString('fr-FR', { maximumFractionDigits: decimales })

const AVERTISSEMENT =
  'Estimations de pré-dimensionnement, d’après des valeurs types de sol et de pluie. Avant un ouvrage important, ' +
  'faites mesurer l’infiltration et vérifier le calcul.'

const METHODE =
  'Compté pour 6 min au moins : les coefficients de Montana ne valent pas en dessous. Débits par la méthode ' +
  'rationnelle (guide Sétra 2006) ; pluies types de l’instruction technique de 1977.'

export function HydrauliqueDeBaissiere({
  scenario,
  element,
  champs,
}: {
  scenario: ScenarioDetail
  element: ElementScenario
  // Champs des hypothèses, avec ce qui est retenu quand ils sont vides.
  champs: (retenu: (cle: string) => string | undefined) => ReactNode
}) {
  const unites = useUIStore((s) => s.unites)
  const { data, isPending, isError } = useHydraulique(scenario)
  const b = data?.baissieres.find((x) => x.element_id === element.id)
  // Le modelé d'une version consultée n'est pas calculé.
  if (scenario.version_consultee) return null
  if (!data || !b) {
    return (
      <section className="hydraulique">
        <h3>Eau de pluie</h3>
        <p className="hint">{isError ? 'Calcul indisponible.' : isPending ? 'Calcul en cours…' : 'Pas de données.'}</p>
      </section>
    )
  }
  const { suffisante, texte } = verdict(b)
  const suivante = scenario.elements.find((e) => e.id === b.vers_id)
  const { hypotheses: h } = b
  return (
    <section className="hydraulique">
      <h3 title={AVERTISSEMENT}>
        Eau de pluie (estimation)
        <Aide texte={AVERTISSEMENT} />
      </h3>
      <p className={suffisante ? 'verdict' : 'verdict insuffisante'}>{texte}</p>
      <dl className="mesures">
        <dt>Surface d’alimentation</dt>
        <dd>{texteSurface(b, unites)}</dd>
        <dt>Pente moyenne</dt>
        <dd>{data.relief ? `${nombre(b.pente_pct, 1)} %` : `inconnue (${nombre(b.pente_pct)} % supposés)`}</dd>
        <dt title={aideCouvertures(b)}>
          Couverture du sol
          <Aide texte={aideCouvertures(b)} />
        </dt>
        <dd>{texteCouvertures(b)}</dd>
        <dt title={aideSols(b)}>
          Type de sol
          <Aide texte={aideSols(b)} />
        </dt>
        <dd>{texteSols(b)}</dd>
        <dt>Volume retenu, pleine</dt>
        <dd>{formaterVolume(b.capacite_m3)}</dd>
        <dt>Infiltrée en</dt>
        <dd>{b.vidange_h == null ? 'ne s’infiltre pas' : `${nombre(b.vidange_h)} h`}</dd>
        <dt title="Le temps que met l’eau du point le plus éloigné pour arriver">Temps de concentration</dt>
        <dd>
          {nombre(b.temps_concentration_min, 1)} min ({h.formule_tc})
        </dd>
      </dl>
      {b.hors_domaine && (
        <p className="alerte-pente">
          ⚠ Plus d’1 km² d’alimentation : la méthode rationnelle surestime alors les débits. Faites faire une étude
          hydrologique.
        </p>
      )}
      {b.bassin_tronque && (
        <p className="alerte-pente">
          ⚠ L’eau arrive aussi de plus loin que le relief étudié : la surface d’alimentation est sous-estimée. Précisez-la
          dans les hypothèses.
        </p>
      )}

      <table>
        <caption>Débit de pointe à l’arrivée</caption>
        <thead>
          <tr>
            <th scope="col">Pluie</th>
            <th scope="col">Intensité</th>
            <th scope="col" title="Coefficient de ruissellement : part de la pluie qui ne s’infiltre pas">
              Ruiss.
            </th>
            <th scope="col">Débit</th>
          </tr>
        </thead>
        <tbody>
          {b.debits.map((d) => (
            <tr key={d.pluie}>
              <th scope="row">{LIBELLES_PLUIE[d.pluie]}</th>
              <td>{nombre(d.intensite_mm_h)} mm/h</td>
              <td>{nombre(100 * d.coefficient)} %</td>
              <td>{formaterDebit(d.debit_l_s)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table>
        <caption>Volumes pour une averse de {nombre(h.duree_pluie_min)} min</caption>
        <thead>
          <tr>
            <th scope="col">Pluie</th>
            <th scope="col">Ruisselé</th>
            <th scope="col" title="Trop-plein des baissières en amont">
              D’amont
            </th>
            <th scope="col" title="Eau qui part au trop-plein">
              Déborde
            </th>
          </tr>
        </thead>
        <tbody>
          {b.volumes.map((v) => (
            <tr key={v.retour_ans}>
              <th scope="row">
                {v.retour_ans} ans ({nombre(v.pluie_mm)} mm)
              </th>
              <td>{formaterVolume(v.ruissele_m3)}</td>
              <td>{formaterVolume(v.recu_m3)}</td>
              <td>{formaterVolume(v.excedent_m3)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Trop-plein : jusqu’à {formaterDebit(b.debit_trop_plein_l_s)}
        {suivante && ` vers ${nomAffiche(suivante, undefined)}`}, soit{' '}
        {formatterLongueurM(Math.max(b.largeur_trop_plein_conseillee_m, 0.1), unites)} de large au moins
        {b.largeur_trop_plein_conseillee_m > b.largeur_trop_plein_m ? (
          <strong className="alerte-pente"> — trop étroit ({formatterLongueurM(b.largeur_trop_plein_m, unites)})</strong>
        ) : (
          ` (${formatterLongueurM(b.largeur_trop_plein_m, unites)} prévus)`
        )}
        .
      </p>
      <Pluviometrie scenario={scenario} />

      <details>
        <summary>Hypothèses et formules</summary>
        {champs((cle) => valeurRetenue(b, cle))}
        <table>
          <caption>
            Temps de concentration selon la formule
            {b.raison_formule && ` — ${h.formule_tc} : ${b.raison_formule}`}
            <Aide texte={METHODE} />
          </caption>
          <tbody>
            {b.formules.map((f) => (
              <tr key={f.nom} className={f.nom === h.formule_tc ? 'retenue' : undefined}>
                <th scope="row">{f.nom}</th>
                <td>{nombre(f.minutes, 1)} min</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  )
}

function Pluviometrie({ scenario }: { scenario: ScenarioDetail }) {
  const { data } = useHydraulique(scenario)
  if (!data) return null
  const { saison_seche: seche, saison_humide: humide } = data
  return (
    <p className="hint" title="D’après la fiche du terrain, « Pluie par mois », où ces valeurs se corrigent">
      Pluie : {nombre(data.precipitations_mm)} mm/an ; {nombre(seche.mm_par_mois)} mm/mois en période sèche ({seche.mois}
      ), {nombre(humide.mm_par_mois)} en période humide ({humide.mois}).
    </p>
  )
}

// Bilan d'une zone de baissières.
export function HydrauliqueDeZone({
  scenario,
  zone,
  champs,
}: {
  scenario: ScenarioDetail
  zone: ElementScenario
  champs: ReactNode
}) {
  const { data } = useHydraulique(scenario)
  const setSelection = useUIStore((s) => s.setSelection)
  if (scenario.version_consultee) return null
  const deLaZone = new Map(
    scenario.elements.filter((e) => e.parent_id === zone.id && e.type_catalogue === BAISSIERE).map((e) => [e.id, e]),
  )
  const baissieres = (data?.baissieres ?? []).filter((b) => deLaZone.has(b.element_id))
  const bilan = bilanZone(baissieres)
  return (
    <section className="hydraulique">
      <h3 title={AVERTISSEMENT}>
        Eau de pluie (estimation)
        <Aide texte={AVERTISSEMENT} />
      </h3>
      {baissieres.length > 0 && (
        <>
          <p>
            Ensemble, elles retiennent jusqu’à <strong>{formaterVolume(bilan.capacite)}</strong>.
          </p>
          <table>
            <caption>Volumes d’une averse</caption>
            <thead>
              <tr>
                <th scope="col">Pluie</th>
                <th scope="col">Ruisselé</th>
                <th scope="col" title="Eau qui quitte la dernière baissière de chaque cascade">
                  Sort de la zone
                </th>
              </tr>
            </thead>
            <tbody>
              {(['decennale', 'centennale'] as const).map((p) => (
                <tr key={p}>
                  <th scope="row">{LIBELLES_PLUIE[p]}</th>
                  <td>{formaterVolume(bilan[p].ruissele)}</td>
                  <td>{formaterVolume(bilan[p].sorti)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {bilan.debordent.length > 0 && (
            <p>
              Débordent à la pluie décennale :{' '}
              {bilan.debordent.map((b, i) => (
                <span key={b.element_id}>
                  {i > 0 && ', '}
                  <button type="button" className="lien-reset" onClick={() => setSelection([b.element_id])}>
                    {nomAffiche(deLaZone.get(b.element_id)!, undefined)} ({nombre(100 * partRetenue(b, 10))} % retenus)
                  </button>
                </span>
              ))}
            </p>
          )}
          <Pluviometrie scenario={scenario} />
        </>
      )}
      <details>
        <summary>
          Hypothèses, pour toute la zone
          <Aide texte="Vides, elles sont estimées d’après le terrain. Celles d’une baissière l’emportent sur celles de sa zone." />
        </summary>
        {champs}
      </details>
    </section>
  )
}
