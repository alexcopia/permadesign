import { useState } from 'react'

import type { ElementScenario, RessourceLiee, ScenarioDetail } from '../api/client'
import { useDetailRessource, useRafraichirRessources, useRessourcesLiees } from '../api/hooks'

// Nature des ressources rattachées par l'ERP (libellés d'affichage ; une nature
// inconnue s'affiche telle quelle).
const NATURES: Record<string, { picto: string; libelle: string }> = {
  implantation: { picto: '🌱', libelle: 'Implantation' },
  entretien: { picto: '✂', libelle: 'Entretien' },
  modele: { picto: '❋', libelle: 'Modèle' },
  produit: { picto: '🏷', libelle: 'Produit' },
  plans: { picto: '📐', libelle: 'Plans' },
  maquette: { picto: '🧊', libelle: 'Maquette' },
  travaux: { picto: '🧱', libelle: 'Travaux' },
  realisation: { picto: '🚧', libelle: 'Réalisation' },
}

const dateCourte = (d: string) =>
  new Date(d).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })

// Informations complémentaires de l'ERP sur un élément livré (spec 10.5) :
// résumé en cache, détail demandé à l'ouverture, ouverture dans l'application
// qui porte la ressource (lien résolu par l'ERP). Jamais de modification de
// la conception.
export function RessourcesLiees({
  scenario,
  element,
}: {
  scenario: ScenarioDetail
  element: ElementScenario
}) {
  const { data, isLoading } = useRessourcesLiees(scenario.id)
  const rafraichir = useRafraichirRessources(scenario.id)
  const reference = element.reference_externe

  return (
    <>
      <h3>Ressources liées</h3>
      {!reference ? (
        <p className="hint">Pas encore livré à l’ERP : aucune ressource liée.</p>
      ) : isLoading ? (
        <p className="hint">Chargement…</p>
      ) : (
        <>
          {data && !data.disponible && (
            <p className="hint ressources-hors-ligne">
              ERP injoignable — informations
              {data.synchronise_le ? ` du ${dateCourte(data.synchronise_le)}` : ' indisponibles'}.
            </p>
          )}
          {(data?.par_reference[reference] ?? []).length === 0 ? (
            <p className="hint">L’ERP ne rattache encore aucune ressource à cet élément.</p>
          ) : (
            <ul className="ressources-liees">
              {data!.par_reference[reference].map((r) => (
                <LigneRessource key={r.ressource_id} scenarioId={scenario.id} ressource={r} />
              ))}
            </ul>
          )}
          <p className="hint ressources-synchro">
            {data?.synchronise_le && `Synchronisé le ${dateCourte(data.synchronise_le)} · `}
            <button
              type="button"
              className="lien"
              disabled={rafraichir.isPending}
              onClick={() => rafraichir.mutate()}
            >
              Actualiser
            </button>
          </p>
        </>
      )}
    </>
  )
}

function LigneRessource({ scenarioId, ressource }: { scenarioId: number; ressource: RessourceLiee }) {
  const [ouvert, setOuvert] = useState(false)
  const {
    data: detail,
    isLoading,
    error,
  } = useDetailRessource(scenarioId, ouvert ? ressource.ressource_id : null)
  const nature = NATURES[ressource.nature] ?? { picto: '•', libelle: ressource.nature }

  return (
    <li>
      <div className="ressource-entete">
        <span className="ressource-picto" title={nature.libelle} aria-hidden>
          {nature.picto}
        </span>
        <div className="ressource-corps">
          <strong>{ressource.libelle}</strong>
          <span className="hint">
            {ressource.application}
            {ressource.etat ? ` · ${ressource.etat}` : ''}
          </span>
        </div>
        <button
          type="button"
          className="lien"
          aria-expanded={ouvert}
          onClick={() => setOuvert((o) => !o)}
          title="Détail demandé à l’ERP"
        >
          {ouvert ? 'Masquer' : 'Détails'}
        </button>
      </div>
      {ouvert && (
        <div className="ressource-detail">
          {isLoading && <p className="hint">Interrogation de l’ERP…</p>}
          {error && <p className="erreur">ERP injoignable : détail indisponible.</p>}
          {detail && (
            <dl>
              {detail.details.map((d) => (
                <div key={d.libelle}>
                  <dt>{d.libelle}</dt>
                  <dd>{d.valeur}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
      {ressource.lien && (
        <a className="bouton-lien" href={ressource.lien} target="_blank" rel="noopener noreferrer">
          Ouvrir dans {ressource.application}
        </a>
      )}
    </li>
  )
}
