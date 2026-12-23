import type { Catalogue, ElementScenario, ScenarioDetail } from '../api/client'
import { useTypesFlux } from '../api/hooks'
import { useCreerFluxHistorise } from '../state/creationFlux'
import { useUIStore } from '../state/uiStore'
import { nomAffiche } from '../utils/baissieres'
import {
  type BilanRessource,
  bilanEchanges,
  couleurRessource,
  fluxPropose,
  formaterQuantite,
  libelleRessource,
  type Poste,
  rapprochements,
} from '../utils/echanges'

const MAX_PROPOSITIONS = 12

// Bilan des ressources du territoire : ce que ses lieux cèdent et recherchent, ce que
// les flux couvrent déjà, et les rapprochements encore possibles.
export function EchangesPanel({
  scenario,
  catalogue,
  peutEditer,
}: {
  scenario: ScenarioDetail
  catalogue: Catalogue
  peutEditer: boolean
}) {
  const { data: types } = useTypesFlux()
  const creerFlux = useCreerFluxHistorise(scenario.id)
  const setSelection = useUIStore((s) => s.setSelection)
  const demanderCentrage = useUIStore((s) => s.demanderCentrage)
  const parId = new Map(scenario.elements.map((e) => [e.id, e]))
  const nom = (e: ElementScenario | undefined) =>
    e ? nomAffiche(e, catalogue.types.find((t) => t.slug === e.type_catalogue)?.libelle) : '?'

  const bilan = bilanEchanges(scenario.elements, scenario.flux)
  const possibles = rapprochements(bilan, scenario.elements, scenario.flux)

  const poste = (p: Poste, unite: string | null) => (
    <li key={p.elementId}>
      <button
        type="button"
        className="calque-nom"
        onClick={() => {
          setSelection([p.elementId])
          demanderCentrage({ type: 'element', id: p.elementId })
        }}
      >
        {nom(parId.get(p.elementId))}
      </button>
      <span>{p.prevu == null ? 'non chiffré' : formaterQuantite(p.prevu, unite)}</span>
    </li>
  )

  return (
    <div className="echanges">
      <h2>Échanges</h2>
      {bilan.length === 0 && (
        <p className="placeholder">
          Aucune ressource déclarée. Sélectionnez un terrain, un commun ou un pôle, puis renseignez ses surplus et ses
          besoins dans sa fiche.
        </p>
      )}
      {possibles.length > 0 && (
        <section>
          <h3>Rapprochements possibles</h3>
          <ul className="rapprochements">
            {possibles.slice(0, MAX_PROPOSITIONS).map((r) => (
              <li key={`${r.ressource}-${r.unite}-${r.sourceId}-${r.destinationId}`}>
                <span>
                  <strong>{libelleRessource(r.ressource, types)}</strong>
                  {r.quantite != null && ` · ${formaterQuantite(r.quantite, r.unite)}`}
                  <br />
                  {nom(parId.get(r.sourceId))} → {nom(parId.get(r.destinationId))}
                </span>
                <button
                  type="button"
                  disabled={!peutEditer}
                  title={peutEditer ? 'Créer le flux' : 'Passez en mode édition pour créer le flux'}
                  onClick={() => void creerFlux(fluxPropose(r, types))}
                >
                  Relier
                </button>
              </li>
            ))}
          </ul>
          {possibles.length > MAX_PROPOSITIONS && (
            <p className="hint">Les {MAX_PROPOSITIONS} plus proches, sur {possibles.length}.</p>
          )}
        </section>
      )}
      {bilan.map((b) => (
        <section key={`${b.ressource}-${b.unite}`} className="bilan-ressource">
          <h3>
            <i style={{ background: `#${couleurRessource(b.ressource).toString(16).padStart(6, '0')}` }} />
            {libelleRessource(b.ressource, types)}
          </h3>
          <Couverture bilan={b} />
          {b.surplus.length > 0 && (
            <>
              <h4>Surplus</h4>
              <ul>{b.surplus.map((p) => poste(p, b.unite))}</ul>
            </>
          )}
          {b.besoins.length > 0 && (
            <>
              <h4>Besoins</h4>
              <ul>{b.besoins.map((p) => poste(p, b.unite))}</ul>
            </>
          )}
          {b.fluxNonComptes > 0 && (
            <p className="hint">
              {b.fluxNonComptes} flux non compté{b.fluxNonComptes > 1 ? 's' : ''} : sans quantité, ou dans une autre unité.
            </p>
          )}
        </section>
      ))}
    </div>
  )
}

function Couverture({ bilan: b }: { bilan: BilanRessource }) {
  if (b.totalBesoins === 0) {
    return <p className="hint">{b.besoins.length > 0 ? 'Besoins non chiffrés.' : 'Aucun besoin sur le territoire.'}</p>
  }
  const part = (b.totalBesoins - b.manque) / b.totalBesoins
  return (
    <>
      <div className="jauge" role="img" aria-label={`Besoins couverts à ${Math.round(part * 100)} %`}>
        <i style={{ width: `${part * 100}%` }} />
      </div>
      <p>
        {Math.round(part * 100)} % des besoins couverts
        {b.manque > 0 && <> · il manque {formaterQuantite(b.manque, b.unite)}</>}
      </p>
      {b.manque > 0 && b.totalSurplus < b.totalBesoins && (
        <p className="hint">
          {b.totalSurplus > 0
            ? `Le territoire ne dispose que de ${formaterQuantite(b.totalSurplus, b.unite)} de surplus.`
            : 'Aucun surplus chiffré sur le territoire.'}
        </p>
      )}
    </>
  )
}
