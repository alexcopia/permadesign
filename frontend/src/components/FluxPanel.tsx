import { api, type FluxScenario, type FluxUpdate, type ScenarioDetail } from '../api/client'
import { useModifierFlux, useSupprimerFlux, useTypesFlux } from '../api/hooks'
import { commandeModif, commandeSuppression, useHistoriqueStore } from '../state/historique'
import { useUIStore } from '../state/uiStore'
import { formatterLongueurM } from '../utils/unites'

const PERIODES = ['jour', 'semaine', 'mois', 'saison', 'an'] as const

export function FluxPanel({ scenario, flux }: { scenario: ScenarioDetail; flux: FluxScenario }) {
  const unites = useUIStore((s) => s.unites)
  const setSelectionFlux = useUIStore((s) => s.setSelectionFlux)
  const modifierBrut = useModifierFlux(scenario.id)
  const supprimerBrut = useSupprimerFlux(scenario.id)
  const enregistrer = useHistoriqueStore((s) => s.enregistrer)
  const { data: typesFlux } = useTypesFlux()

  // Enveloppes qui enregistrent l'action pour l'annulation (avant/après déduits
  // du flux courant pour la modification ; restauration pour la suppression).
  const modifier = {
    mutate: ({ fluxId, data }: { fluxId: number; data: FluxUpdate }) => {
      const avant: FluxUpdate = {}
      for (const cle of Object.keys(data) as (keyof FluxUpdate)[]) {
        ;(avant as Record<string, unknown>)[cle] = (flux as Record<string, unknown>)[cle]
      }
      modifierBrut.mutate({ fluxId, data })
      enregistrer(commandeModif('Flux', (d) => api.modifierFlux(fluxId, d), avant, data))
    },
  }
  const supprimer = {
    mutate: (fluxId: number) => {
      supprimerBrut.mutate(fluxId)
      enregistrer(
        commandeSuppression(
          'Suppression de flux',
          () => api.restaurerFlux(scenario.id, flux),
          () => api.supprimerFlux(fluxId),
        ),
      )
    },
  }

  const nomElement = (id: number) => {
    const e = scenario.elements.find((el) => el.id === id)
    return e?.nom || e?.type_catalogue || `#${id}`
  }
  const chemins = scenario.elements.filter((e) => e.primitive_geometrique === 'ligne')

  return (
    <div>
      <h2>Flux</h2>
      <p>
        <strong>{nomElement(flux.source_id)}</strong> → <strong>{nomElement(flux.destination_id)}</strong>
      </p>
      <p className="hint">
        Distance calculée :{' '}
        {flux.distance_m != null ? formatterLongueurM(flux.distance_m, unites) : '—'}
        {flux.chemin_id != null ? ' (le long du chemin)' : ' (vol d’oiseau)'}
      </p>

      <label>
        Type de flux
        <select
          value={flux.type_flux_id ?? ''}
          onChange={(e) =>
            modifier.mutate({
              fluxId: flux.id,
              data: e.target.value
                ? { type_flux_id: e.target.value, type_flux_libre: null }
                : { type_flux_id: null, type_flux_libre: flux.type_flux_libre || 'flux libre' },
            })
          }
        >
          <option value="">— texte libre —</option>
          {(typesFlux ?? []).map((t) => (
            <option key={t.slug} value={t.slug}>
              {t.libelle}
            </option>
          ))}
        </select>
      </label>
      {!flux.type_flux_id && (
        <label>
          Intitulé libre
          <input
            defaultValue={flux.type_flux_libre ?? ''}
            onBlur={(e) =>
              e.target.value !== (flux.type_flux_libre ?? '') &&
              modifier.mutate({ fluxId: flux.id, data: { type_flux_libre: e.target.value } })
            }
          />
        </label>
      )}

      <div className="champ-double">
        <label>
          Quantité
          <input
            type="number"
            step="any"
            defaultValue={flux.quantite_valeur ?? ''}
            onBlur={(e) =>
              modifier.mutate({
                fluxId: flux.id,
                data: { quantite_valeur: e.target.value === '' ? null : Number(e.target.value) },
              })
            }
          />
        </label>
        <label>
          Unité
          <input
            defaultValue={flux.quantite_unite ?? ''}
            placeholder="kg"
            onBlur={(e) =>
              modifier.mutate({ fluxId: flux.id, data: { quantite_unite: e.target.value || null } })
            }
          />
        </label>
      </div>

      <div className="champ-double">
        <label>
          Fréquence
          <input
            type="number"
            step="any"
            defaultValue={flux.frequence_valeur ?? ''}
            onBlur={(e) =>
              modifier.mutate({
                fluxId: flux.id,
                data: { frequence_valeur: e.target.value === '' ? null : Number(e.target.value) },
              })
            }
          />
        </label>
        <label>
          par
          <select
            value={flux.frequence_periode ?? ''}
            onChange={(e) =>
              modifier.mutate({
                fluxId: flux.id,
                data: { frequence_periode: (e.target.value || null) as typeof flux.frequence_periode },
              })
            }
          >
            <option value="">—</option>
            {PERIODES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="champ-double">
        <label>
          Temps de travail (h)
          <input
            type="number"
            step="any"
            defaultValue={flux.temps_travail_valeur ?? ''}
            onBlur={(e) =>
              modifier.mutate({
                fluxId: flux.id,
                data: {
                  temps_travail_valeur: e.target.value === '' ? null : Number(e.target.value),
                },
              })
            }
          />
        </label>
        <label>
          par
          <select
            value={flux.temps_travail_periode ?? ''}
            onChange={(e) =>
              modifier.mutate({
                fluxId: flux.id,
                data: {
                  temps_travail_periode: (e.target.value || null) as typeof flux.temps_travail_periode,
                },
              })
            }
          >
            <option value="">—</option>
            {PERIODES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label>
        Chemin rattaché
        <select
          value={flux.chemin_id ?? ''}
          onChange={(e) =>
            modifier.mutate({
              fluxId: flux.id,
              data: { chemin_id: e.target.value ? Number(e.target.value) : null },
            })
          }
        >
          <option value="">— vol d'oiseau —</option>
          {chemins.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nom || `Chemin #${c.id}`}
            </option>
          ))}
        </select>
      </label>

      <button
        type="button"
        className="danger"
        onClick={() => {
          supprimer.mutate(flux.id)
          setSelectionFlux(null)
        }}
      >
        Supprimer le flux
      </button>
    </div>
  )
}
