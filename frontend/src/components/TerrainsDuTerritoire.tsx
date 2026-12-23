// Liens entre terrains et territoires, sur leurs fiches.

import { Link } from 'react-router-dom'

import type { Terrain } from '../api/client'
import { useCandidats, useRetirerDuTerritoire, useTerritoiresDuTerrain } from '../api/hooks'
import { suffixeTerritoire } from '../state/contexteTerritoire'
import { useUIStore } from '../state/uiStore'
import { formatterSurfaceTerritoire } from '../utils/unites'

// Fiche d'un territoire : ses terrains (réservé à son propriétaire, qui les choisit).
export function TerrainsDuTerritoire({
  territoire,
  carteId,
  onChoisir,
}: {
  territoire: Terrain
  // Carte à laquelle revenir depuis un terrain.
  carteId: number | null
  onChoisir: () => void
}) {
  const { data: candidats, isLoading } = useCandidats(territoire.id)
  const unites = useUIStore((s) => s.unites)
  const integres = (candidats ?? []).filter((c) => c.integre)
  const autres = (candidats ?? []).length - integres.length
  return (
    <section className="fiche-carte terrains-territoire">
      <h2>Terrains du territoire</h2>
      {isLoading && <p className="placeholder">Chargement…</p>}
      {!isLoading && integres.length === 0 && <p className="placeholder">Aucun terrain intégré.</p>}
      <ul className="liste-terrains">
        {integres.map((c) => (
          <li key={c.id}>
            <Link to={`/terrains/${c.id}${suffixeTerritoire(territoire.id, carteId)}`}>
              <span className="code-terrain">{c.code}</span>
              {c.nom}
            </Link>
            <span className="hint">{formatterSurfaceTerritoire(c.surface_m2, unites)}</span>
          </li>
        ))}
      </ul>
      <button type="button" onClick={onChoisir}>
        Ajouter ou retirer des terrains…
      </button>
      {autres > 0 && (
        <p className="hint">
          {autres} autre{autres > 1 ? 's terrains sont' : ' terrain est'} dans les limites.
        </p>
      )}
    </section>
  )
}

// Fiche d'un terrain : les territoires où il figure. Son propriétaire peut l'en retirer.
export function TerritoiresDuTerrain({ terrain, monTerrain }: { terrain: Terrain; monTerrain: boolean }) {
  const { data: territoires } = useTerritoiresDuTerrain(terrain.id)
  const retirer = useRetirerDuTerritoire(terrain.id)
  if (!territoires?.length) return null
  return (
    <section className="fiche-carte terrains-territoire">
      <h2>Territoires</h2>
      <ul className="liste-terrains">
        {territoires.map((t) => (
          <li key={t.id}>
            {t.accessible ? (
              <Link to={`/terrains/${t.id}`}>
                <span className="code-terrain">{t.code}</span>
                {t.nom}
              </Link>
            ) : (
              <span title="Ce territoire ne vous est pas partagé">
                <span className="code-terrain">{t.code}</span>
                {t.nom}
              </span>
            )}
            {!t.mien && t.proprietaire && <span className="hint">{t.proprietaire}</span>}
            {monTerrain && (
              <button
                type="button"
                className="lien-reset"
                disabled={retirer.isPending}
                title="Le terrain n’apparaît plus sur la carte de ce territoire ; il n’est pas supprimé"
                onClick={() => retirer.mutate(t.id)}
              >
                Retirer du territoire
              </button>
            )}
          </li>
        ))}
      </ul>
      {retirer.error && <p className="erreur">{retirer.error.message}</p>}
    </section>
  )
}
