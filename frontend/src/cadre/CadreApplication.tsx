import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { APPLICATIONS, type IdApplication } from './applications'

export interface EntreeMenu {
  cle: string
  libelle: string
  icone: ReactNode
  actif?: boolean
  badge?: number
  vers?: string
  onClick?: () => void
}

// Cadre commun des outils de la suite : barre d'application en haut, menu
// latéral repliable (rail d'icônes ↔ libellés) à gauche, contenu au centre.
export function CadreApplication({
  barre,
  menu,
  menuDeplie = true,
  actionPrincipale,
  application,
  children,
}: {
  barre: ReactNode
  menu?: EntreeMenu[]
  menuDeplie?: boolean
  actionPrincipale?: ReactNode
  application: IdApplication
  children: ReactNode
}) {
  return (
    <div className="cadre-app">
      {barre}
      <div className="cadre-app-corps">
        {menu && (
          <nav className={`menu-lateral${menuDeplie ? ' deplie' : ''}`} aria-label="Navigation">
            {actionPrincipale}
            {menu.map((e) => {
              const contenu = (
                <>
                  <span className="menu-lateral-icone">{e.icone}</span>
                  <span className="menu-lateral-libelle">{e.libelle}</span>
                  {e.badge != null && e.badge > 0 && <span className="menu-lateral-badge">{e.badge}</span>}
                </>
              )
              return e.vers ? (
                <Link
                  key={e.cle}
                  to={e.vers}
                  className={`menu-lateral-entree${e.actif ? ' actif' : ''}`}
                  title={e.libelle}
                >
                  {contenu}
                </Link>
              ) : (
                <button
                  key={e.cle}
                  type="button"
                  className={`menu-lateral-entree${e.actif ? ' actif' : ''}`}
                  onClick={e.onClick}
                  title={e.libelle}
                >
                  {contenu}
                </button>
              )
            })}
            <span className="menu-lateral-sep" />
            <p className="menu-lateral-rubrique">Suite</p>
            {APPLICATIONS.filter((a) => a.id !== application).map((a) => (
              <a
                key={a.id}
                href={a.url ?? '/'}
                target="_blank"
                rel="noopener noreferrer"
                className="menu-lateral-entree"
                title={`${a.nom} — ${a.description} (nouvelle fenêtre)`}
              >
                <span className="menu-lateral-icone pastille-app" style={{ background: a.couleur }}>
                  <a.Icone />
                </span>
                <span className="menu-lateral-libelle">{a.nom}</span>
              </a>
            ))}
          </nav>
        )}
        <main className="cadre-app-contenu">{children}</main>
      </div>
    </div>
  )
}
