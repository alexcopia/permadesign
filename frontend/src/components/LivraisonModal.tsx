import { useState } from 'react'

import { api, type ScenarioDetail } from '../api/client'
import { useCatalogue, useHabitatsErp, useLivrer, useTerrain, useVersions } from '../api/hooks'
import { rendrePlan } from '../canvas/rapport/planScenario'
import { appliquerCalqueSols } from '../utils/sols'

// Export vers l'ERP (spec 10.3), réservé aux designers : une version rejoint un habitat.
// L'afficher au client ou la lier à un projet se fait ensuite dans l'ERP.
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
  const { data: habitats, error: erreurHabitats } = useHabitatsErp()
  const { data: versions } = useVersions(scenario.id)
  const { data: catalogue } = useCatalogue()
  const { data: terrain } = useTerrain(scenario.terrain_id)
  const livrer = useLivrer(scenario.id, scenario.terrain_id)
  const [habitatSaisi, setHabitatSaisi] = useState<string | null>(null)
  // Reprendre l'habitat du dernier export, sinon laisser choisir, pour ne pas exporter
  // chez un autre client.
  const dernier = (versions ?? []).flatMap((v) => v.livraisons).sort((a, b) => a.id - b.id).at(-1)?.habitat_id
  const habitat = habitatSaisi ?? habitats?.find((h) => h.id === dernier)?.id ?? ''
  const [versionId, setVersionId] = useState<number | null>(versionInitiale)
  const [preparation, setPreparation] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  // L'image accompagne l'export ; ne pas pouvoir la dessiner n'empêche pas d'exporter.
  const dessinerPlan = async (): Promise<string | null> => {
    if (!catalogue || !terrain) return null
    try {
      const montre = versionId === null ? scenario : await api.obtenirScenarioVersion(scenario.id, versionId)
      return await rendrePlan(appliquerCalqueSols(montre, false), catalogue, terrain)
    } catch (e) {
      console.warn('Image du plan non jointe', e)
      return null
    }
  }

  const valider = async () => {
    setErreur(null)
    setPreparation(true)
    const image = await dessinerPlan()
    setPreparation(false)
    livrer.mutate(
      { habitat_id: habitat, version_id: versionId, image },
      {
        onSuccess: (r) => {
          setMessage(
            `Version ${r.version.version} exportée vers « ${r.livraison.habitat_libelle} »` +
              (r.livraison.indice ? `, indice ${r.livraison.indice}` : '') +
              (r.version_creee ? ' (version prise d’office)' : '') +
              '. Le client ne la voit pas encore : affichez-la depuis la page de l’habitat, dans l’ERP.' +
              (r.guildes_sans_modele
                ? ` ${r.guildes_sans_modele} guilde(s) dessinée(s) sans guilde choisie : aucune implantation créée dans PermaGuild. Choisissez-la dans leur fiche, puis exportez à nouveau.`
                : ''),
          )
        },
        onError: (e) => setErreur(e instanceof Error ? e.message : 'Export impossible'),
      },
    )
  }

  return (
    <div className="modal-backdrop" onClick={onFermer}>
      <div className="modal modal-versions" onClick={(e) => e.stopPropagation()}>
        <h2>Exporter vers l’ERP</h2>
        <p className="hint">
          Le design rejoint l’habitat choisi, tel qu’il est dans cette version. Toute évolution passera par un
          nouvel export.
        </p>
        {message ? (
          <p className="succes">{message}</p>
        ) : (
          <form
            className="version-formulaire"
            onSubmit={(e) => {
              e.preventDefault()
              void valider()
            }}
          >
            <label>
              Habitat
              <select value={habitat} onChange={(e) => setHabitatSaisi(e.target.value)} disabled={!habitats?.length}>
                <option value="">Choisir l’habitat…</option>
                {(habitats ?? []).map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.libelle}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Version à exporter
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
            {habitats?.length === 0 && (
              <p className="hint">Aucun habitat ne vous est ouvert : il faut être designer d’un de ses projets dans l’ERP.</p>
            )}
            {erreurHabitats && <p className="erreur">Habitats indisponibles. {erreurHabitats.message}</p>}
            {erreur && <p className="erreur">{erreur}</p>}
            <div className="modal-actions">
              <button type="submit" className="primaire" disabled={!habitat || preparation || livrer.isPending}>
                {preparation || livrer.isPending ? 'Export en cours…' : 'Exporter'}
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
