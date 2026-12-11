import { type FormEvent, useState } from 'react'

import {
  useAjouterPartage,
  useCreerJetonIntegration,
  useDefinirVisibilite,
  useJetonsIntegration,
  usePartages,
  useRetirerPartage,
  useRevoquerJetonIntegration,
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

        <Integrations scenarioId={scenario.id} />

        <button type="button" className="lien-reset modal-fermer" onClick={onFermer}>
          Fermer
        </button>
      </div>
    </div>
  )
}

// Applications externes (ex. PermaGuild) autorisées à synchroniser le scénario
// via POST /integrations/import (en-tête X-Jeton-Integration). Leurs mises à
// jour s'appliquent directement, même pendant l'édition d'un designer.
function Integrations({ scenarioId }: { scenarioId: number }) {
  const { data: jetons } = useJetonsIntegration(scenarioId)
  const creer = useCreerJetonIntegration(scenarioId)
  const revoquer = useRevoquerJetonIntegration(scenarioId)
  const [nom, setNom] = useState('')
  const [nouveau, setNouveau] = useState<string | null>(null)

  const soumettre = async (e: FormEvent) => {
    e.preventDefault()
    if (!nom.trim()) return
    const cree = await creer.mutateAsync(nom.trim())
    setNouveau(cree.jeton)
    setNom('')
  }

  return (
    <>
      <h3>Applications externes</h3>
      <p className="hint">
        Un jeton permet à une application (ex. PermaGuild) de synchroniser ce scénario. Ses mises à
        jour s’appliquent directement, même pendant l’édition.
      </p>
      <form className="partage-ajout" onSubmit={soumettre}>
        <input placeholder="Nom (ex. PermaGuild)" value={nom} onChange={(e) => setNom(e.target.value)} />
        <button type="submit" disabled={!nom.trim() || creer.isPending}>
          Créer un jeton
        </button>
      </form>
      {nouveau && (
        <p className="jeton-nouveau">
          Copiez ce jeton maintenant, il ne sera plus affiché :
          <br />
          <code>{nouveau}</code>{' '}
          <button type="button" className="lien-reset" onClick={() => navigator.clipboard?.writeText(nouveau)}>
            Copier
          </button>
        </p>
      )}
      <ul className="partage-liste">
        {(jetons ?? []).map((j) => (
          <li key={j.id}>
            <span>
              {j.nom} <span className="hint">{j.prefixe}…</span>
            </span>
            <span className="hint">
              {j.dernier_usage_le
                ? `utilisé le ${new Date(j.dernier_usage_le).toLocaleDateString('fr-FR')}`
                : 'jamais utilisé'}
            </span>
            <button type="button" className="lien-reset" onClick={() => revoquer.mutate(j.id)}>
              Révoquer
            </button>
          </li>
        ))}
        {jetons?.length === 0 && <li className="placeholder">Aucune application autorisée.</li>}
      </ul>
    </>
  )
}
