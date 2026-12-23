import { useState } from 'react'

import type { Terrain, TerrainCandidat } from '../api/client'
import { useCandidats, useIntegrerTerrains } from '../api/hooks'
import { useUIStore } from '../state/uiStore'
import { formatterSurfaceTerritoire } from '../utils/unites'

const pourcent = (part: number) => `${Math.max(1, Math.round(part * 100))} %`

// Terrains situés dans les limites du territoire : ceux que l'on coche y figurent. Rouverte
// à tout moment pour en ajouter ou en retirer.
export function IntegrationTerrainsModal({ territoire, onFermer }: { territoire: Terrain; onFermer: () => void }) {
  const { data: candidats, isPending, error } = useCandidats(territoire.id)
  const integrer = useIntegrerTerrains(territoire.id)
  const unites = useUIStore((s) => s.unites)
  // Ce que l'utilisateur a changé ; sinon : les intégrés, et au premier passage ceux
  // qui sont entièrement dans les limites.
  const [choix, setChoix] = useState<Record<number, boolean>>({})
  const premiere = !candidats?.some((c) => c.integre)
  const coche = (c: TerrainCandidat) => choix[c.id] ?? (c.integre || (premiere && c.entier))

  const ajouter = (candidats ?? []).filter((c) => !c.integre && coche(c)).map((c) => c.id)
  const retirer = (candidats ?? []).filter((c) => c.integre && !coche(c)).map((c) => c.id)
  const nb = ajouter.length + retirer.length

  return (
    <div className="modal-backdrop" onClick={onFermer}>
      <form
        className="modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          integrer.mutate({ ajouter, retirer }, { onSuccess: onFermer })
        }}
      >
        <h2>Terrains du territoire</h2>
        <p className="hint">
          Terrains auxquels vous avez accès et situés dans les limites de « {territoire.nom} ». Cochés, ils y figurent
          sous leur nom, et l’on peut les ouvrir depuis la carte.
        </p>
        {isPending && <p className="placeholder">Recherche des terrains…</p>}
        {candidats?.length === 0 && (
          <p className="placeholder">
            Aucun terrain dans ces limites. Créez-en, ou élargissez les limites du territoire, puis revenez ici.
          </p>
        )}
        <ul className="liste-candidats">
          {candidats?.map((c) => (
            <li key={c.id}>
              <label>
                <input
                  type="checkbox"
                  checked={coche(c)}
                  onChange={(e) => setChoix({ ...choix, [c.id]: e.target.checked })}
                />
                <span className="code-terrain">{c.code}</span>
                <span className="candidat-nom">
                  {c.nom}
                  <small>
                    {formatterSurfaceTerritoire(c.surface_m2, unites)}
                    {!c.mien && c.proprietaire ? ` · ${c.proprietaire}` : ''}
                    {!c.entier && ` · ${c.part_incluse > 0 ? `inclus à ${pourcent(c.part_incluse)}` : 'hors des limites'}`}
                  </small>
                </span>
              </label>
            </li>
          ))}
        </ul>
        {retirer.length > 0 && (
          <p className="hint">
            Un terrain retiré emporte ses flux d’échanges ; il les retrouve s’il est réintégré dans les 30 jours. Le
            terrain lui-même n’est pas supprimé.
          </p>
        )}
        {(error ?? integrer.error) && <p className="erreur">{(error ?? integrer.error)!.message}</p>}
        <div className="modal-actions">
          <button type="button" onClick={onFermer}>
            {premiere ? 'Plus tard' : 'Annuler'}
          </button>
          <button type="submit" className="primaire" disabled={nb === 0 || integrer.isPending}>
            {integrer.isPending
              ? 'Enregistrement…'
              : retirer.length === 0
                ? `Intégrer${ajouter.length > 0 ? ` (${ajouter.length})` : ''}`
                : 'Enregistrer'}
          </button>
        </div>
      </form>
    </div>
  )
}
