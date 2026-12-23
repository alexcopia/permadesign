import type { ReactNode } from 'react'

import { ecartHachures } from '../utils/semiologie'
import type { IconeRendu } from '../canvas/iconRegistry'

const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`

// Hachures d'une zone de contrainte dans un petit dessin SVG (légende, vignette).
export function Hachures({ id, icone, ecart = 5 }: { id: string; icone: IconeRendu; ecart?: number }) {
  return (
    <pattern
      id={id}
      width={ecart}
      height={ecart}
      patternUnits="userSpaceOnUse"
      patternTransform={`rotate(${icone.trame === 'vent' ? 0 : (icone.angle ?? 45)})`}
    >
      <path
        d={icone.trame === 'croisees' ? `M0 0H${ecart}M0 0V${ecart}` : `M0 0H${ecart}`}
        stroke={css(icone.couleur)}
        strokeWidth="1.6"
      />
    </pattern>
  )
}

// Échantillon d'un style de la carte : aplat, trame, trait ou point.
export function Echantillon({
  icone,
  genre,
  nom,
}: {
  icone: IconeRendu
  genre: 'zone' | 'ligne' | 'point'
  nom: string // distingue les trames d'une même page
}) {
  let dessin: ReactNode
  if (genre === 'ligne') {
    dessin = (
      <path
        d="M2 8h28"
        stroke={css(icone.couleur)}
        strokeWidth={Math.min(icone.epaisseur ?? 3, 9)}
        strokeOpacity={icone.opacite ?? 1}
        strokeDasharray={icone.pointille ? (icone.tirets ?? [6, 4]).map((t) => Math.min(t, 9)).join(' ') : undefined}
      />
    )
  } else if (genre === 'point') {
    dessin = <circle cx="16" cy="8" r="5" fill={css(icone.couleur)} stroke={css(icone.couleurContour)} strokeWidth="1.4" />
  } else {
    const id = `trame-${nom}`
    dessin = (
      <>
        {icone.trame && (
          <defs>
            <Hachures id={id} icone={icone} ecart={ecartHachures(null) / 2.4} />
          </defs>
        )}
        <rect
          x="2" y="2" width="28" height="12"
          fill={icone.trame ? `url(#${id})` : css(icone.couleur)}
          fillOpacity={icone.trame ? 1 : 0.55}
          stroke={css(icone.couleurContour)}
          strokeDasharray={icone.trame ? '3 2' : undefined}
        />
      </>
    )
  }
  return (
    <svg viewBox="0 0 32 16" width="32" height="16" aria-hidden="true">
      {dessin}
    </svg>
  )
}
