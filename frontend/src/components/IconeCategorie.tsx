import type { ReactNode } from 'react'

// Pictogrammes maison des catégories du catalogue (onglets de la barre de
// construction). Slug inconnu → pastille générique.

const trait = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

const TRACES: Record<string, ReactNode> = {
  eau: <path d="M12 3.5c3.5 4.4 5.5 7.6 5.5 10.3a5.5 5.5 0 0 1-11 0c0-2.7 2-5.9 5.5-10.3z" {...trait} />,
  structures_legeres: (
    <>
      <path d="M4 11 12 5l8 6" {...trait} />
      <path d="M6 10v9h12v-9M10 19v-5h4v5" {...trait} />
    </>
  ),
  circulation: (
    <>
      <path d="M9 20c1-5 1.5-11 2-16M15 20c-1-5-1.5-11-2-16" {...trait} />
      <path d="M12 17v1.5M12 12v1.5M12 7v1.5" {...trait} />
    </>
  ),
  vegetal: (
    <>
      <path d="M6 19c0-8 5-13 13-13 0 8-5 13-13 13z" {...trait} />
      <path d="M6 19 14 11" {...trait} />
    </>
  ),
  elevage: (
    <>
      <path d="M8 18c-2.5-1-3.5-3.5-3-6l3-1 1-4 3 1c3 0 6 2.5 6 6.5 0 2.5-2 4.5-5 4.5z" {...trait} />
      <path d="M9 19v2M13 19v2" {...trait} />
    </>
  ),
  clotures_limites: (
    <>
      <path d="M6 20V7l1.5-2L9 7v13M15 20V7l1.5-2L18 7v13" {...trait} />
      <path d="M4 10h16M4 16h16" {...trait} />
    </>
  ),
  energie: <path d="M13 3 6 13.5h5L10 21l8-11h-5z" {...trait} />,
  zone: (
    <>
      <circle cx="12" cy="12" r="8" {...trait} />
      <circle cx="12" cy="12" r="4.5" {...trait} />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
    </>
  ),
  topologie: (
    <>
      <path d="M3 17c3-2 5-6 9-6s6 4 9 6" {...trait} />
      <path d="M6 17c2-1.5 3.5-3.5 6-3.5s4 2 6 3.5M3 20h18" {...trait} />
    </>
  ),
  toutes: (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" {...trait} />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" {...trait} />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" {...trait} />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" {...trait} />
    </>
  ),
}

export function IconeCategorie({ slug, taille = 20 }: { slug: string; taille?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={taille} height={taille} aria-hidden="true">
      {TRACES[slug] ?? <circle cx="12" cy="12" r="6" {...trait} />}
    </svg>
  )
}
