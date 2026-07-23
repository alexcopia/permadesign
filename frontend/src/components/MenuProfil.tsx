import { useState } from 'react'

import { useLogout, useMe } from '../api/hooks'
import { ProfilModal } from './ProfilModal'

export function MenuProfil() {
  const { data: me } = useMe()
  const logout = useLogout()
  const [ouvert, setOuvert] = useState(false)
  const [profilOuvert, setProfilOuvert] = useState(false)
  if (!me) return null

  const base = me.nom.trim() || me.email
  const initiales = base.slice(0, 2).toUpperCase()

  return (
    <div className="menu-profil">
      <button
        type="button"
        className="avatar"
        onClick={() => setOuvert((o) => !o)}
        title={`${me.nom} · ${me.email}`}
        aria-haspopup="menu"
        aria-expanded={ouvert}
      >
        {initiales}
      </button>
      {ouvert && (
        <>
          <div className="menu-profil-fond" onClick={() => setOuvert(false)} />
          <div className="menu-profil-liste" role="menu">
            <div className="menu-profil-tete">
              <strong>{me.nom}</strong>
              <span>{me.email}</span>
            </div>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setProfilOuvert(true)
                setOuvert(false)
              }}
            >
              Profil &amp; paramètres
            </button>
            <button
              type="button"
              role="menuitem"
              className="danger"
              onClick={() => {
                setOuvert(false)
                logout()
              }}
            >
              Déconnexion
            </button>
          </div>
        </>
      )}
      {profilOuvert && <ProfilModal onClose={() => setProfilOuvert(false)} />}
    </div>
  )
}
