import type { Catalogue, FluxCreate, ScenarioDetail } from '../api/client'
import { useTypesFlux } from '../api/hooks'
import { nomAffiche } from '../utils/baissieres'
import { bilanEchanges, fluxPropose, formaterQuantite, libelleRessource, rapprochements } from '../utils/echanges'

// Type du flux qu'on vient de tracer. Entre deux lieux d'un territoire, ce que l'un cède
// et dont l'autre a besoin vient en tête, quantité comprise.
export function ChoixFlux({
  scenario,
  catalogue,
  source,
  destination,
  onCreer,
  onFermer,
}: {
  scenario: ScenarioDetail
  catalogue: Catalogue
  source: number
  destination: number
  onCreer: (data: FluxCreate) => void
  onFermer: () => void
}) {
  const { data: types } = useTypesFlux()
  const nom = (id: number) => {
    const e = scenario.elements.find((el) => el.id === id)
    return e ? nomAffiche(e, catalogue.types.find((t) => t.slug === e.type_catalogue)?.libelle) : `#${id}`
  }
  const proposes = rapprochements(bilanEchanges(scenario.elements, scenario.flux), scenario.elements, scenario.flux).filter(
    (r) => r.sourceId === source && r.destinationId === destination,
  )
  const creer = (data: FluxCreate) => {
    onCreer(data)
    onFermer()
  }

  return (
    <div className="modal-backdrop" onClick={onFermer}>
      <div className="modal modal-flux" onClick={(e) => e.stopPropagation()}>
        <h2>Type de flux</h2>
        <p className="hint">
          {nom(source)} → {nom(destination)}
        </p>
        {proposes.length > 0 && (
          <>
            <h3>Surplus de l’un, besoin de l’autre</h3>
            <div className="choix-flux">
              {proposes.map((r) => (
                <button key={`${r.ressource}-${r.unite}`} type="button" className="primaire" onClick={() => creer(fluxPropose(r, types))}>
                  {libelleRessource(r.ressource, types)}
                  {r.quantite != null && ` · ${formaterQuantite(r.quantite, r.unite)}`}
                </button>
              ))}
            </div>
            <h3>Autre ressource</h3>
          </>
        )}
        <div className="choix-flux">
          {(types ?? []).map((t) => (
            <button
              key={t.slug}
              type="button"
              onClick={() =>
                creer({ type_flux_id: t.slug, source_id: source, destination_id: destination, quantite_unite: t.unite_defaut })
              }
            >
              {t.libelle}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const champ = (e.target as HTMLFormElement).elements.namedItem('libre') as HTMLInputElement
            const intitule = champ.value.trim()
            if (intitule) creer({ type_flux_libre: intitule, source_id: source, destination_id: destination })
          }}
        >
          <input name="libre" placeholder="…ou texte libre" />
          <button type="submit">Créer</button>
        </form>
      </div>
    </div>
  )
}
