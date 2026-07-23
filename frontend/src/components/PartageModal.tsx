import { type FormEvent, useState } from 'react'

import {
  useAjouterPartage,
  useDefinirVisibilite,
  usePartages,
  useRetirerPartage,
} from '../api/hooks'

export function PartageModal({
  scenario,
  onFermer,
}: {
  scenario: { id: number; nom: string; visibilite: string }
  onFermer: () => void
}) {
  const { data: partages } = usePartages(scenario.id, true)
  const definirVisibilite = useDefinirVisibilite(scenario.id)
  const ajouter = useAjouterPartage(scenario.id)
  const retirer = useRetirerPartage(scenario.id)

  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'viewer' | 'editor'>('viewer')
  const estPublic = scenario.visibilite === 'public'

  const soumettre = async (e: FormEvent) => {
    e.preventDefault()
    if (!email.trim()) return
    await ajouter.mutateAsync({ email: email.trim(), role })
    setEmail('')
  }

  return (
    <div className="modal-backdrop" onClick={onFermer}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Partager « {scenario.nom} »</h2>

        <label className="champ-booleen">
          <input
            type="checkbox"
            checked={estPublic}
            onChange={(e) => definirVisibilite.mutate(e.target.checked ? 'public' : 'prive')}
          />{' '}
          Public — visible en lecture par tous les utilisateurs connectés
        </label>

        <h3>Personnes</h3>
        <form className="partage-ajout" onSubmit={soumettre}>
          <input
            type="email"
            placeholder="email@exemple.fr"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <select value={role} onChange={(e) => setRole(e.target.value as 'viewer' | 'editor')}>
            <option value="viewer">Lecture</option>
            <option value="editor">Édition</option>
          </select>
          <button type="submit" disabled={!email.trim() || ajouter.isPending}>
            Ajouter
          </button>
        </form>
        {ajouter.error && <p className="auth-erreur">{(ajouter.error as Error).message}</p>}

        <ul className="partage-liste">
          {(partages ?? []).map((p) => (
            <li key={p.user_id}>
              <span>
                {p.nom} <span className="hint">{p.email}</span>
              </span>
              <span className="partage-role">{p.role === 'editor' ? 'Édition' : 'Lecture'}</span>
              <button type="button" className="lien-reset" onClick={() => retirer.mutate(p.user_id)}>
                Retirer
              </button>
            </li>
          ))}
          {partages?.length === 0 && <li className="placeholder">Aucun partage individuel.</li>}
        </ul>

        <button type="button" className="lien-reset modal-fermer" onClick={onFermer}>
          Fermer
        </button>
      </div>
    </div>
  )
}
