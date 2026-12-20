// Pictogrammes des applications de la suite (registre : applications.ts).

// Pictogrammes maison (24×24, traits arrondis) dans une pastille colorée.
const trait = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

export function IconePermaDesign() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {/* Parcelle en perspective + pousse. */}
      <path d="M3 15.5 12 11l9 4.5-9 4.5z" {...trait} />
      <path d="M12 11V5.5" {...trait} />
      <path
        d="M12 7.5c0-2 1.6-3.5 3.8-3.5 0 2-1.6 3.5-3.8 3.5zM12 8.5C12 6.8 10.6 5.5 8.6 5.5c0 1.7 1.4 3 3.4 3z"
        {...trait}
      />
    </svg>
  )
}

export function IconePermaGuild() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {/* Guilde : trois plantes compagnes. */}
      <path d="M4 20h16" {...trait} />
      <path
        d="M12 20V9M12 12c-3 0-4.5-2-4.5-4.5 3 0 4.5 2 4.5 4.5zM12 10c2.6 0 4-1.8 4-4-2.6 0-4 1.8-4 4z"
        {...trait}
      />
      <path
        d="M6 20v-4.5M6 16.5c-1.6 0-2.5-1-2.5-2.5 1.6 0 2.5 1 2.5 2.5zM18 20v-5M18 16c1.6 0 2.5-1 2.5-2.5-1.6 0-2.5 1-2.5 2.5z"
        {...trait}
      />
    </svg>
  )
}

export function IconeErp() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {/* Gestion : caisse / registre. */}
      <path d="M4 8.5 12 4l8 4.5v8L12 21l-8-4.5z" {...trait} />
      <path d="M4 8.5 12 13l8-4.5M12 13v8" {...trait} />
    </svg>
  )
}
