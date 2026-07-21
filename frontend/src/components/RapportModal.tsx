import { useState } from 'react'

import { api, type Notation, type ScenarioDetail } from '../api/client'
import { useCatalogue, useScenarios, useTerrain, useTypesFlux } from '../api/hooks'
import { iconeDuType } from '../canvas/iconRegistry'
import { composerRapport } from '../canvas/rapport/composerRapport'
import { prechargerTextures } from '../canvas/textures/registreTextures'

// Modale d'export du rapport ODT. Le scénario courant est le principal ; on peut
// cocher d'autres scénarios du terrain comme variantes (insérées à la suite).
export function RapportModal({
  scenario,
  onFermer,
}: {
  scenario: ScenarioDetail
  onFermer: () => void
}) {
  const { data: scenarios } = useScenarios(scenario.terrain_id)
  const { data: catalogue } = useCatalogue()
  const { data: typesFlux } = useTypesFlux()
  const { data: terrain } = useTerrain(scenario.terrain_id)

  const [variantesIds, setVariantesIds] = useState<number[]>([])
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const autres = (scenarios ?? []).filter((s) => s.id !== scenario.id)

  const basculer = (id: number) =>
    setVariantesIds((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]))

  const generer = async () => {
    if (!catalogue) return
    setEnCours(true)
    setErreur(null)
    try {
      // On garde l'ordre d'affichage (celui du terrain) pour les variantes.
      const idsOrdonnes = autres.filter((s) => variantesIds.includes(s.id)).map((s) => s.id)
      const variantes = await Promise.all(idsOrdonnes.map((id) => api.obtenirScenario(id)))
      // Dernière notation permacole de chaque scénario (la plus récente), + config.
      const tousIds = [scenario.id, ...idsOrdonnes]
      const [config, ...listes] = await Promise.all([
        api.obtenirRapportConfig().catch(() => null),
        ...tousIds.map((id) => api.listerNotations(id).catch((): Notation[] => [])),
      ])
      const notations = new Map<number, Notation | null>()
      tousIds.forEach((id, i) => {
        const recente = [...listes[i]].sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0]
        notations.set(id, recente ?? null)
      })

      // Pré-rasterise les textures utilisées (le rendu hors-écran est one-shot).
      if (catalogue) {
        const typesParSlug = new Map(catalogue.types.map((t) => [t.slug, t]))
        const paires: { slug: string | null | undefined; couleur: string | null | undefined }[] = []
        for (const sc of [scenario, ...variantes]) {
          for (const e of sc.elements) {
            if (e.texture) {
              const icone = iconeDuType(typesParSlug.get(e.type_catalogue))
              paires.push({
                slug: e.texture,
                couleur: e.couleur ?? `#${icone.couleur.toString(16).padStart(6, '0')}`,
              })
            }
            if (e.texture_secondaire) {
              paires.push({ slug: e.texture_secondaire, couleur: e.couleur_secondaire ?? '#c0392b' })
            }
          }
        }
        await prechargerTextures(paires)
      }

      const payload = await composerRapport({
        principal: scenario,
        variantes,
        catalogue,
        terrain: terrain ?? null,
        typesFlux,
        notations,
        config,
      })
      const blob = await api.genererRapportOdt(payload)
      const url = URL.createObjectURL(blob)
      const lien = document.createElement('a')
      lien.href = url
      lien.download = `${payload.nom_fichier}.odt`
      lien.click()
      URL.revokeObjectURL(url)
      onFermer()
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Erreur inconnue')
    } finally {
      setEnCours(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onFermer}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Exporter un rapport (ODT)</h2>
        <p className="hint">
          Scénario principal : <strong>{scenario.nom}</strong>. Cochez d'autres scénarios pour les
          ajouter comme variantes (avec le détail de leurs différences).
        </p>

        {autres.length === 0 ? (
          <p className="placeholder">Aucun autre scénario sur ce terrain.</p>
        ) : (
          <div className="rapport-variantes">
            {autres.map((s) => (
              <label key={s.id} className="rapport-variante">
                <input
                  type="checkbox"
                  checked={variantesIds.includes(s.id)}
                  onChange={() => basculer(s.id)}
                />
                {s.nom}
              </label>
            ))}
          </div>
        )}

        {erreur && <p className="erreur">{erreur}</p>}

        <div className="modal-actions">
          <button type="button" onClick={onFermer} disabled={enCours}>
            Annuler
          </button>
          <button type="button" className="primaire" onClick={generer} disabled={enCours || !catalogue}>
            {enCours ? 'Génération…' : 'Générer le rapport'}
          </button>
        </div>
      </div>
    </div>
  )
}
