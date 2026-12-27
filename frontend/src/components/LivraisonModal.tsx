import { useState } from 'react'

import type { ScenarioDetail } from '../api/client'
import { useEtapesLivraison, useLivrer, useVersions } from '../api/hooks'

// Livraison à l'ERP (spec 10.3) : publier une version, qui devient un livrable
// immuable. L'ERP est maître du processus : il fournit les étapes (loi MOP,
// BIM, méthode permacole…), que PermaDesign propose sans les interpréter.
export function LivraisonModal({
  scenario,
  versionInitiale = null,
  onFermer,
}: {
  scenario: ScenarioDetail
  // Version présélectionnée ; null = état actuel.
  versionInitiale?: number | null
  onFermer: () => void
}) {
  const { data: etapes, error: erreurEtapes } = useEtapesLivraison(scenario.id)
  const { data: versions } = useVersions(scenario.id)
  const livrer = useLivrer(scenario.id, scenario.terrain_id)
  const [etapeSaisie, setEtapeSaisie] = useState<string | null>(null)
  // L'ERP propose les étapes de tous les projets : reprendre celle de la dernière
  // livraison, sinon laisser choisir, pour ne pas livrer chez un autre client.
  const derniere = (versions ?? []).flatMap((v) => v.livraisons).sort((a, b) => a.id - b.id).at(-1)?.etape_id
  const etape = etapeSaisie ?? etapes?.find((et) => et.id === derniere)?.id ?? ''
  const [versionId, setVersionId] = useState<number | null>(versionInitiale)
  const [erreur, setErreur] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const valider = () => {
    setErreur(null)
    livrer.mutate(
      { etape_id: etape, version_id: versionId },
      {
        onSuccess: (r) => {
          const refs = Object.keys(r.references_attribuees).length
          setMessage(
            `Version ${r.version.version} livrée : ${r.livraison.etape_libelle}` +
              (r.livraison.indice ? `, indice ${r.livraison.indice}` : '') +
              (r.version_creee ? ' (version prise d’office)' : '') +
              (refs ? ` — ${refs} élément(s) référencé(s) dans l’ERP` : '') +
              '.' +
              (r.guildes_sans_modele
                ? ` ${r.guildes_sans_modele} guilde(s) dessinée(s) sans guilde choisie : aucune implantation créée dans PermaGuild. Choisissez-la dans leur fiche, puis livrez à nouveau.`
                : ''),
          )
        },
        onError: (e) => setErreur(e instanceof Error ? e.message : 'Livraison impossible'),
      },
    )
  }

  return (
    <div className="modal-backdrop" onClick={onFermer}>
      <div className="modal modal-versions" onClick={(e) => e.stopPropagation()}>
        <h2>Livrer à l’ERP</h2>
        <p className="hint">
          La version livrée devient un livrable immuable dans l’ERP. Toute évolution passera par une nouvelle
          version livrée.
        </p>
        {message ? (
          <p className="succes">{message}</p>
        ) : (
          <form
            className="version-formulaire"
            onSubmit={(e) => {
              e.preventDefault()
              valider()
            }}
          >
            <label>
              Étape (fournie par l’ERP)
              <select value={etape} onChange={(e) => setEtapeSaisie(e.target.value)} disabled={!etapes}>
                <option value="">Choisir l’étape…</option>
                {(etapes ?? []).map((et) => (
                  <option key={et.id} value={et.id}>
                    {et.libelle}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Version à livrer
              <select
                value={versionId ?? ''}
                onChange={(e) => setVersionId(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">État actuel (nouvelle version s’il a changé)</option>
                {[...(versions ?? [])].reverse().map((v) => (
                  <option key={v.id} value={v.id}>
                    v{v.version} — {v.nom}
                  </option>
                ))}
              </select>
            </label>
            {erreurEtapes && <p className="erreur">Étapes indisponibles. {erreurEtapes.message}</p>}
            {erreur && <p className="erreur">{erreur}</p>}
            <div className="modal-actions">
              <button type="submit" className="primaire" disabled={!etape || livrer.isPending}>
                Livrer
              </button>
            </div>
          </form>
        )}
        <div className="modal-actions">
          <button type="button" onClick={onFermer}>
            Fermer
          </button>
        </div>
      </div>
    </div>
  )
}
