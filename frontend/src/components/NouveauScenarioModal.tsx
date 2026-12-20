import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { useCreerScenario, useScenarios } from '../api/hooks'

// Nouveau scénario d'un terrain : initial (terrain vide) ou dérivé d'un
// scénario existant. Une dérivation prend d'office un instantané immuable du
// scénario de départ (version), base de la filiation.
export function NouveauScenarioModal({
  terrainId,
  depuisParDefaut,
  onFermer,
}: {
  terrainId: number
  // Scénario de départ proposé (null = terrain vide).
  depuisParDefaut: number | null
  onFermer: () => void
}) {
  const navigate = useNavigate()
  const { data: scenarios } = useScenarios(terrainId)
  const creer = useCreerScenario(terrainId)
  const [nom, setNom] = useState('')
  const [depuis, setDepuis] = useState<number | null>(depuisParDefaut)
  const [description, setDescription] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)
  const parent = scenarios?.find((s) => s.id === depuis)

  const valider = () => {
    if (!nom.trim()) return
    creer.mutate(
      { nom: nom.trim(), description: description.trim() || undefined, depuis_scenario_id: depuis ?? undefined },
      {
        onSuccess: (cree) => {
          onFermer()
          navigate(`/scenarios/${cree.id}`)
        },
        onError: (e) => setErreur(e instanceof Error ? e.message : 'Création impossible'),
      },
    )
  }

  return (
    <div className="modal-backdrop" onClick={onFermer}>
      <form
        className="modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          valider()
        }}
      >
        <h2>Nouveau scénario</h2>
        <label>
          Nom
          <input value={nom} autoFocus onChange={(e) => setNom(e.target.value)} placeholder="Variante verger" />
        </label>
        <label>
          Partir de
          <select
            value={depuis ?? ''}
            onChange={(e) => setDepuis(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Terrain vide (scénario initial)</option>
            {(scenarios ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.est_reference ? '★ ' : ''}
                {s.nom}
                {s.derniere_version ? ` (v${s.derniere_version})` : ''}
              </option>
            ))}
          </select>
          <span className="hint">
            {parent
              ? `Un instantané immuable de « ${parent.nom} » est enregistré comme version, puis copié.`
              : 'Le scénario part du terrain vide (seuls les éléments préexistants du terrain).'}
          </span>
        </label>
        <label>
          Description
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={parent ? `Dérivé de « ${parent.nom} »` : 'Scénario initial'}
          />
        </label>
        {erreur && <p className="erreur">{erreur}</p>}
        <div className="modal-actions">
          <button type="button" onClick={onFermer}>
            Annuler
          </button>
          <button type="submit" className="primaire" disabled={!nom.trim() || creer.isPending}>
            Créer le scénario
          </button>
        </div>
      </form>
    </div>
  )
}
