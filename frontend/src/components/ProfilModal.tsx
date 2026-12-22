import { useState } from 'react'

import { useChangerMotDePasse, useMajProfil, useMe } from '../api/hooks'
import { LONGUEUR_MIN_MOT_DE_PASSE } from '../api/token'
import { type SystemeUnites, useUIStore } from '../state/uiStore'
import { OptionAnimations } from './OptionAnimations'

export function ProfilModal({ onClose }: { onClose: () => void }) {
  const { data: me } = useMe()
  const majProfil = useMajProfil()
  const changerMdp = useChangerMotDePasse()
  const unites = useUIStore((s) => s.unites)
  const setUnites = useUIStore((s) => s.setUnites)

  const [nom, setNom] = useState(me?.nom ?? '')
  const [ancien, setAncien] = useState('')
  const [nouveau, setNouveau] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  if (!me) return null

  const enregistrer = async () => {
    setMessage(null)
    await majProfil.mutateAsync({ nom, parametres: { unites } })
    setMessage('Profil enregistré.')
  }

  const changer = async () => {
    setMessage(null)
    await changerMdp.mutateAsync({ ancien, nouveau })
    setAncien('')
    setNouveau('')
    setMessage('Mot de passe modifié.')
  }

  const erreur = (majProfil.error ?? changerMdp.error) as Error | null

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Profil &amp; paramètres</h2>
        <label>
          Nom
          <input value={nom} onChange={(e) => setNom(e.target.value)} />
        </label>
        <label>
          Email
          <input type="email" value={me.email} disabled title="L'email n'est pas modifiable" />
          <span className="hint">L'email (identifiant de compte) n'est pas modifiable.</span>
        </label>
        <label>
          Unités
          <select value={unites} onChange={(e) => setUnites(e.target.value as SystemeUnites)}>
            <option value="metrique">Métrique (m)</option>
            <option value="imperial">Impérial (ft)</option>
          </select>
        </label>
        <OptionAnimations />
        <button
          type="button"
          className="primaire"
          onClick={() => void enregistrer()}
          disabled={majProfil.isPending}
        >
          Enregistrer
        </button>

        <h3>Changer le mot de passe</h3>
        <label>
          Mot de passe actuel
          <input type="password" value={ancien} onChange={(e) => setAncien(e.target.value)} />
        </label>
        <label>
          Nouveau mot de passe
          <input
            type="password"
            value={nouveau}
            onChange={(e) => setNouveau(e.target.value)}
            minLength={LONGUEUR_MIN_MOT_DE_PASSE}
            autoComplete="new-password"
          />
          <span className="hint">{LONGUEUR_MIN_MOT_DE_PASSE} caractères au minimum.</span>
        </label>
        <button
          type="button"
          onClick={() => void changer()}
          disabled={!ancien || nouveau.length < LONGUEUR_MIN_MOT_DE_PASSE || changerMdp.isPending}
        >
          Modifier le mot de passe
        </button>

        {erreur && <p className="auth-erreur">{erreur.message}</p>}
        {message && <p className="hint">{message}</p>}
        <button type="button" className="lien-reset modal-fermer" onClick={onClose}>
          Fermer
        </button>
      </div>
    </div>
  )
}
