import { useState } from 'react'

import type { Scenario } from '../api/client'
import { useModifierScenario } from '../api/hooks'

// Nom et courte description d'un scénario (affichée sur la fiche du terrain).
export function DescriptionScenarioModal({ scenario, onFermer }: { scenario: Scenario; onFermer: () => void }) {
  const modifier = useModifierScenario(scenario.id, scenario.terrain_id)
  const [nom, setNom] = useState(scenario.nom)
  const [description, setDescription] = useState(scenario.description ?? '')
  const [erreur, setErreur] = useState<string | null>(null)

  return (
    <div className="modal-backdrop" onClick={onFermer}>
      <form
        className="modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          modifier.mutate(
            { nom: nom.trim(), description },
            {
              onSuccess: onFermer,
              onError: (err) => setErreur(err instanceof Error ? err.message : 'Enregistrement impossible'),
            },
          )
        }}
      >
        <h2>Nom et description</h2>
        <label>
          Nom
          <input value={nom} autoFocus onChange={(e) => setNom(e.target.value)} />
        </label>
        <label>
          Description
          <textarea value={description} rows={3} onChange={(e) => setDescription(e.target.value)} />
        </label>
        {erreur && <p className="erreur">{erreur}</p>}
        <div className="modal-actions">
          <button type="button" onClick={onFermer}>
            Annuler
          </button>
          <button type="submit" className="primaire" disabled={!nom.trim() || modifier.isPending}>
            Enregistrer
          </button>
        </div>
      </form>
    </div>
  )
}
