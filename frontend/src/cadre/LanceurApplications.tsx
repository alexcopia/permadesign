import { useState } from 'react'

import { APPLICATIONS, type IdApplication } from './applications'

function IconeGrille() {
  // 3×3 points façon lanceur d'applications.
  const cx = [4, 10, 16]
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
      {cx.map((y) => cx.map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" fill="currentColor" />))}
    </svg>
  )
}

// Lanceur d'applications (⊞) de la suite Permacopia : tuiles des outils, celle
// de l'application courante marquée. Les autres s'ouvrent dans une nouvelle
// fenêtre.
export function LanceurApplications({ courante }: { courante: IdApplication }) {
  const [ouvert, setOuvert] = useState(false)

  const ouvrir = (url: string) => {
    setOuvert(false)
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  return (
    <div className="menu-apps">
      <button
        type="button"
        className="barre-app-icone"
        onClick={() => setOuvert((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={ouvert}
        title="Applications Permacopia"
        aria-label="Applications Permacopia"
      >
        <IconeGrille />
      </button>
      {ouvert && (
        <>
          <div className="menu-profil-fond" onClick={() => setOuvert(false)} />
          <div className="lanceur" role="menu">
            <p className="lanceur-titre">Suite Permacopia</p>
            <div className="lanceur-grille">
              {APPLICATIONS.map((app) => {
                const ici = app.id === courante
                return (
                  <button
                    key={app.id}
                    type="button"
                    role="menuitem"
                    className={`lanceur-tuile${ici ? ' ici' : ''}`}
                    title={
                      ici
                        ? `${app.nom} — vous êtes ici`
                        : `${app.nom} — ${app.description} (nouvelle fenêtre)`
                    }
                    onClick={() => (app.url ? ouvrir(app.url) : setOuvert(false))}
                  >
                    <span className="lanceur-pastille" style={{ background: app.couleur }}>
                      <app.Icone />
                    </span>
                    <span className="lanceur-nom">{app.nom}</span>
                    <span className="lanceur-desc">{ici ? 'Vous êtes ici' : app.description}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
