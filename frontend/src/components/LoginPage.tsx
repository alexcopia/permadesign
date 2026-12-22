import { type FormEvent, useState } from 'react'

import { useLogin, useRegister } from '../api/hooks'
import { LONGUEUR_MIN_MOT_DE_PASSE } from '../api/token'

export function LoginPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [motDePasse, setMotDePasse] = useState('')
  const [nom, setNom] = useState('')

  const login = useLogin()
  const register = useRegister()
  const enCours = login.isPending || register.isPending
  const erreur = (login.error ?? register.error) as Error | null

  const soumettre = (e: FormEvent) => {
    e.preventDefault()
    if (mode === 'login') login.mutate({ email, motDePasse })
    else register.mutate({ email, mot_de_passe: motDePasse, nom })
  }

  return (
    <div className="auth-page">
      <div className="auth-carte">
        <h1>PermaDesign</h1>
        <p className="auth-sous">Conception permacole</p>
        <div className="auth-onglets">
          <button
            type="button"
            className={mode === 'login' ? 'actif' : ''}
            onClick={() => setMode('login')}
          >
            Connexion
          </button>
          <button
            type="button"
            className={mode === 'register' ? 'actif' : ''}
            onClick={() => setMode('register')}
          >
            Créer un compte
          </button>
        </div>
        <form className="auth-form" onSubmit={soumettre}>
          {mode === 'register' && (
            <label>
              Nom
              <input value={nom} onChange={(e) => setNom(e.target.value)} required />
            </label>
          )}
          <label>
            Email
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </label>
          <label>
            Mot de passe
            <input
              type="password"
              value={motDePasse}
              onChange={(e) => setMotDePasse(e.target.value)}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              // Seulement à l'inscription : un compte existant peut avoir un mot de passe plus court.
              minLength={mode === 'login' ? undefined : LONGUEUR_MIN_MOT_DE_PASSE}
              required
            />
          </label>
          {erreur && <p className="auth-erreur">{erreur.message}</p>}
          <button type="submit" className="primaire" disabled={enCours}>
            {mode === 'login' ? 'Se connecter' : 'Créer le compte'}
          </button>
        </form>
        {/* Les comptes de démonstration n'existent pas en production. */}
        {import.meta.env.DEV && mode === 'login' && (
          <p className="auth-demo">
            Compte de démonstration : <code>demo@permacopia.fr</code> / <code>demo1234</code>
          </p>
        )}
      </div>
    </div>
  )
}
