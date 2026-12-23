// Système d'unités (spec 12.9) : stockage interne canonique métrique,
// conversion à l'affichage et à la saisie selon la préférence utilisateur.

import type { SystemeUnites } from '../state/uiStore'

const PIEDS_PAR_METRE = 3.280839895

const nombre = (v: number, decimales: number) =>
  v.toLocaleString('fr-FR', { maximumFractionDigits: decimales })

export function formatterLongueurM(metres: number, unites: SystemeUnites): string {
  if (unites === 'imperial') {
    const pieds = metres * PIEDS_PAR_METRE
    return `${nombre(pieds, pieds < 10 ? 2 : 1)} ft`
  }
  return `${nombre(metres, metres < 10 ? 2 : 1)} m`
}

export function formatterSurfaceM2(m2: number, unites: SystemeUnites): string {
  if (unites === 'imperial') {
    const pieds2 = m2 * PIEDS_PAR_METRE * PIEDS_PAR_METRE
    return `${nombre(pieds2, pieds2 < 10 ? 2 : 1)} ft²`
  }
  return `${nombre(m2, m2 < 10 ? 2 : 1)} m²`
}

// À l'échelle d'un territoire : hectares dès qu'il y en a un.
export function formatterSurfaceTerritoire(m2: number, unites: SystemeUnites): string {
  if (unites === 'imperial' || m2 < 10_000) return formatterSurfaceM2(m2, unites)
  return `${nombre(m2 / 10_000, m2 < 100_000 ? 2 : 1)} ha`
}

export const formatSurface = (territoire: boolean) => (territoire ? formatterSurfaceTerritoire : formatterSurfaceM2)

// La taille de cellule est un préréglage, pas une simple conversion :
// 40 cm en métrique, 16 pouces (0,4064 m) en impérial (spec 12.9).
export const PREREGLAGES_CELLULE: Record<SystemeUnites, { valeur_m: number; libelle: string }> = {
  metrique: { valeur_m: 0.4, libelle: '40 cm' },
  imperial: { valeur_m: 0.4064, libelle: '16 in' },
}

export function formatterCellule(tailleM: number, unites: SystemeUnites): string {
  if (unites === 'imperial') {
    const pouces = (tailleM * 100) / 2.54
    return `${nombre(pouces, 1)} in`
  }
  return `${nombre(tailleM * 100, 0)} cm`
}
