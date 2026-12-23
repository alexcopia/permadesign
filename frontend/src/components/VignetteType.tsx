import type { TypeCatalogue } from '../api/client'
import { iconeDuType } from '../canvas/iconRegistry'
import { Hachures } from './Echantillon'

// Vignette d'un type du catalogue, façon tuile de jeu de construction : une
// parcelle isométrique sur laquelle est posée la silhouette du type (forme et
// couleurs de iconRegistry / catalogue). Dessin maison, sans asset externe.

type Forme = 'cercle' | 'goutte' | 'carre' | 'trait' | 'losange' | 'etoile'

function lireIcone(type: TypeCatalogue | undefined) {
  const icone = (type?.icone ?? {}) as Record<string, unknown>
  return {
    couleur: typeof icone.couleur === 'string' ? icone.couleur : '#8d8577',
    contour: typeof icone.couleur_contour === 'string' ? icone.couleur_contour : '#5f574a',
    forme: (typeof icone.forme === 'string' ? icone.forme : 'cercle') as Forme,
    pointille: Boolean(icone.pointille),
  }
}

export function VignetteType({ type, taille = 56 }: { type: TypeCatalogue | undefined; taille?: number }) {
  const { couleur, contour, forme, pointille } = lireIcone(type)
  const tiret = pointille ? '3 2' : undefined
  const estZone = type?.est_zone != null
  const trame = iconeDuType(type).trame ? `vignette-${type?.slug}` : null
  return (
    <svg
      className="vignette-type"
      viewBox="0 0 64 52"
      width={taille}
      height={(taille * 52) / 64}
      aria-hidden="true"
    >
      {/* Socle : parcelle isométrique avec tranche de terre. */}
      <path d="M32 14 60 28 32 42 4 28z" fill="#cfe0b8" />
      <path d="M4 28v4l28 14v-4zM60 28v4L32 46v-4z" fill="#a88a5f" />
      <path d="M32 42v4L60 32v-4z" fill="#8f7349" />
      <path d="M32 14 60 28 32 42 4 28z" fill="none" stroke="#9db584" strokeWidth="0.8" />
      {estZone && (
        <path
          d="M32 18 52 28 32 38 12 28z"
          fill={trame ? `url(#${trame})` : couleur}
          fillOpacity={trame ? 1 : 0.45}
          stroke={contour}
          strokeWidth="1.2"
          strokeDasharray={trame ? '3 2' : (tiret ?? '0')}
        />
      )}
      {trame && (
        <defs>
          <Hachures id={trame} icone={iconeDuType(type)} />
        </defs>
      )}
      {!estZone && forme === 'goutte' && (
        <>
          <ellipse cx="32" cy="29" rx="15" ry="7.5" fill={couleur} stroke={contour} strokeWidth="1.2" />
          <ellipse cx="28" cy="27.5" rx="5" ry="2" fill="#ffffff" fillOpacity="0.45" />
        </>
      )}
      {!estZone && forme === 'cercle' && (
        <>
          <ellipse cx="32" cy="31" rx="9" ry="4.5" fill="#000" fillOpacity="0.12" />
          <path
            d="M32 9c6 0 9.5 5 9.5 10.5S37 29 32 29s-9.5-4-9.5-9.5S26 9 32 9z"
            fill={couleur}
            stroke={contour}
            strokeWidth="1.2"
          />
          <path d="M32 29v3" stroke={contour} strokeWidth="2" strokeLinecap="round" />
        </>
      )}
      {!estZone && forme === 'carre' && (
        <>
          {/* Petit volume bâti (cube isométrique). */}
          <path d="M32 12 46 19v10L32 36 18 29V19z" fill={couleur} />
          <path d="M32 12 46 19 32 26 18 19z" fill="#ffffff" fillOpacity="0.28" />
          <path d="M32 26v10L46 29V19z" fill="#000000" fillOpacity="0.16" />
          <path
            d="M32 12 46 19v10L32 36 18 29V19zM18 19l14 7 14-7M32 26v10"
            fill="none"
            stroke={contour}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
        </>
      )}
      {!estZone && forme === 'losange' && (
        <path
          d="M32 18 50 27 32 36 14 27z"
          fill={couleur}
          fillOpacity="0.85"
          stroke={contour}
          strokeWidth="1.2"
          strokeDasharray={tiret}
        />
      )}
      {!estZone && forme === 'trait' && (
        <>
          <path
            d="M10 33 C 22 25, 36 34, 54 23"
            fill="none"
            stroke={contour}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={tiret}
          />
          <path
            d="M10 33 C 22 25, 36 34, 54 23"
            fill="none"
            stroke={couleur}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={tiret}
          />
        </>
      )}
      {!estZone && forme === 'etoile' && (
        <path
          d="M32 10l3.6 7.4 8.1 1.2-5.9 5.7 1.4 8.1L32 28.6l-7.2 3.8 1.4-8.1-5.9-5.7 8.1-1.2z"
          fill={couleur}
          stroke={contour}
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
      )}
    </svg>
  )
}
