import { useMe, useTerrains } from '../api/hooks'
import { estTerritoire } from '../utils/territoire'
import type { EntreeMenu } from '../cadre/CadreApplication'

// Entrées du menu latéral de navigation entre terrains, communes à l'accueil
// et à la fiche d'un terrain. La vue choisie est portée par l'URL (/?vue=…).

export type VueAccueil = 'tous' | 'mes' | 'partages' | 'territoires'

export const trait = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

const ICONE_TOUS = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 9 12 4l9 5-9 5z" {...trait} />
    <path d="m3 14 9 5 9-5" {...trait} />
  </svg>
)
const ICONE_MES = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 11 12 5l8 6v8H4z" {...trait} />
    <path d="M10 19v-5h4v5" {...trait} />
  </svg>
)
const ICONE_PARTAGES = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="9" cy="9" r="3" {...trait} />
    <circle cx="17" cy="10" r="2.5" {...trait} />
    <path
      d="M3.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5M14.5 15.2c.8-.5 1.6-.7 2.5-.7 2 0 3.6 1.2 4 3.5"
      {...trait}
    />
  </svg>
)

const ICONE_TERRITOIRES = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 7 11 3.5l9 4-1.5 10L11 20.5 4 17z" {...trait} strokeDasharray="3 2.4" />
    <path d="m8 9 4-1.5 1.5 3L9 12zM13.5 13.5l3.5-1-.5 3.5-3 .5z" {...trait} />
  </svg>
)

export const VUES_ACCUEIL: VueAccueil[] = ['tous', 'mes', 'partages', 'territoires']

export function urlVue(vue: VueAccueil): string {
  return vue === 'tous' ? '/' : `/?vue=${vue}`
}

// `vueActive` : null hors de l'accueil (aucune entrée surlignée).
export function useEntreesMenuTerrains(vueActive: VueAccueil | null): EntreeMenu[] {
  const { data: me } = useMe()
  const { data: terrains } = useTerrains()
  const nbTerritoires = (terrains ?? []).filter(estTerritoire).length
  const parcelles = (terrains ?? []).filter((t) => !estTerritoire(t))
  const nbMes = parcelles.filter((t) => t.owner_id === me?.id).length
  const nbAutres = parcelles.length - nbMes
  return [
    {
      cle: 'territoires',
      libelle: 'Territoires',
      icone: ICONE_TERRITOIRES,
      actif: vueActive === 'territoires',
      badge: nbTerritoires,
      vers: urlVue('territoires'),
    },
    {
      cle: 'tous',
      libelle: 'Tous les terrains',
      icone: ICONE_TOUS,
      actif: vueActive === 'tous',
      vers: urlVue('tous'),
    },
    {
      cle: 'mes',
      libelle: 'Mes terrains',
      icone: ICONE_MES,
      actif: vueActive === 'mes',
      badge: nbMes,
      vers: urlVue('mes'),
    },
    {
      cle: 'partages',
      libelle: 'Partagés & publics',
      icone: ICONE_PARTAGES,
      actif: vueActive === 'partages',
      badge: nbAutres,
      vers: urlVue('partages'),
    },
  ]
}
