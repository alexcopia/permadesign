import { useState } from 'react'

// Grille d'applications (façon « gaufre » Google) donnant accès aux autres
// services de l'écosystème. Chaque application s'ouvre dans une nouvelle fenêtre.
// URLs provisoires (prototype) — à câbler sur les vrais services externes.
const APPLICATIONS: { nom: string; url: string; emoji: string; description: string }[] = [
  {
    nom: 'PermaGuild',
    url: 'https://permaguild.permacopia.fr',
    emoji: '🌱',
    description: 'Catalogue de guildes & compagnonnages',
  },
  {
    nom: 'ERP',
    url: 'https://erp.permacopia.fr',
    emoji: '📦',
    description: 'Gestion (stocks, cultures, récoltes)',
  },
]

function IconeGrille() {
  // 3×3 points façon lanceur d'applications Google.
  const cx = [4, 10, 16]
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
      {cx.map((y) => cx.map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" fill="currentColor" />))}
    </svg>
  )
}

export function MenuApplications() {
  const [ouvert, setOuvert] = useState(false)

  const ouvrir = (url: string) => {
    setOuvert(false)
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  return (
    <div className="menu-apps">
      <button
        type="button"
        className="menu-apps-declencheur"
        onClick={() => setOuvert((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={ouvert}
        title="Applications"
      >
        <IconeGrille />
      </button>
      {ouvert && (
        <>
          <div className="menu-profil-fond" onClick={() => setOuvert(false)} />
          <div className="menu-apps-grille" role="menu">
            {APPLICATIONS.map((app) => (
              <button
                key={app.nom}
                type="button"
                role="menuitem"
                className="menu-apps-item"
                title={`${app.nom} — ${app.description} (nouvelle fenêtre)`}
                onClick={() => ouvrir(app.url)}
              >
                <span className="menu-apps-emoji" aria-hidden="true">
                  {app.emoji}
                </span>
                <span>{app.nom}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
