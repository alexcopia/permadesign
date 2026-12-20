import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { MenuProfil } from '../components/MenuProfil'
import { applicationParId, type IdApplication } from './applications'
import { LanceurApplications } from './LanceurApplications'

export interface EtapeFil {
  libelle: ReactNode
  vers?: string
  titre?: string
  // Étape qui s'allonge avec la fenêtre (ex. le terrain).
  extensible?: boolean
}

// Barre d'application commune à la suite Permacopia (façon suite bureautique
// en ligne) : menu, marque + outil, fil de contexte, zone centrale libre
// (recherche…), actions propres à l'écran, lanceur d'applications, profil.
export function BarreApplication({
  application,
  onMenu,
  menuActif = false,
  titreMenu = 'Menu',
  filAriane = [],
  centre,
  actions,
}: {
  application: IdApplication
  onMenu?: () => void
  menuActif?: boolean
  titreMenu?: string
  filAriane?: EtapeFil[]
  centre?: ReactNode
  actions?: ReactNode
}) {
  const app = applicationParId(application)
  return (
    <header className="barre-app">
      {onMenu && (
        <button
          type="button"
          className="barre-app-icone"
          onClick={onMenu}
          aria-pressed={menuActif}
          title={titreMenu}
          aria-label={titreMenu}
        >
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
            <path
              d="M3 5.5h14M3 10h14M3 14.5h14"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
        </button>
      )}
      <Link to="/" className="barre-app-marque" title={`${app.nom} — accueil`}>
        <span className="barre-app-logo" style={{ background: app.couleur }}>
          <app.Icone />
        </span>
        <span className="barre-app-noms">
          <span className="barre-app-suite">Permacopia</span>
          <strong className="barre-app-outil">{app.nom}</strong>
        </span>
      </Link>
      {filAriane.length > 0 && (
        <nav className="fil-ariane" aria-label="Contexte">
          {filAriane.map((etape, i) => (
            <Fragment key={i}>
              <span className="fil-ariane-sep" aria-hidden="true">
                ›
              </span>
              {etape.vers ? (
                <Link to={etape.vers} title={etape.titre} className={etape.extensible ? 'extensible' : undefined}>
                  {etape.libelle}
                </Link>
              ) : (
                <span className={`fil-ariane-etape${etape.extensible ? ' extensible' : ''}`} title={etape.titre}>
                  {etape.libelle}
                </span>
              )}
            </Fragment>
          ))}
        </nav>
      )}
      <div className="barre-app-centre">{centre}</div>
      <div className="barre-app-actions">{actions}</div>
      <LanceurApplications courante={application} />
      <MenuProfil />
    </header>
  )
}

// Champ de recherche de la barre d'application (pilule claire sur fond sombre).
export function RechercheBarre({
  valeur,
  onChange,
  placeholder,
  onValider,
  children,
}: {
  valeur: string
  onChange: (v: string) => void
  placeholder: string
  onValider?: () => void
  children?: ReactNode
}) {
  return (
    <div className="recherche-barre">
      <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
        <circle cx="8.5" cy="8.5" r="5" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="m12.5 12.5 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      <input
        value={valeur}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onValider?.()
          if (e.key === 'Escape') onChange('')
        }}
        placeholder={placeholder}
        aria-label={placeholder}
      />
      {children}
    </div>
  )
}
