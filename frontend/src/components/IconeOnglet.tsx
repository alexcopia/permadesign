import type { ReactNode } from 'react'

import type { PanneauLateral } from '../state/uiStore'

// Pictogrammes maison des onglets du panneau latéral (fiche de jeu).

const trait = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

const TRACES: Record<PanneauLateral, ReactNode> = {
  element: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3" {...trait} />
      <circle cx="10" cy="10" r="2.5" {...trait} />
      <path d="M7 17c1-2 2.5-3 5-3s4 1 5 3" {...trait} />
    </>
  ),
  calques: (
    <>
      <path d="M12 4 21 9l-9 5-9-5z" {...trait} />
      <path d="m3 13.5 9 5 9-5" {...trait} />
    </>
  ),
  echanges: (
    <>
      <path d="M4 8.5h13M14 5 17.5 8.5 14 12" {...trait} />
      <path d="M20 15.5H7M10 12 6.5 15.5 10 19" {...trait} />
    </>
  ),
  signalements: (
    <>
      <path d="M12 4 21 19H3z" {...trait} />
      <path d="M12 10v4M12 16.5v.5" {...trait} />
    </>
  ),
  tableau_bord: <path d="M5 19V11M10 19V6M15 19v-5M20 19V9M3 19h18" {...trait} />,
  notation: <path d="m12 4 2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.5-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z" {...trait} />,
}

export function IconeOnglet({ cle }: { cle: PanneauLateral }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" className="icone-onglet">
      {TRACES[cle]}
    </svg>
  )
}
