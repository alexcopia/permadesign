import type { SystemeUnites } from '../state/uiStore'

// Barre d'échelle graphique : longueur « ronde » (1, 2 ou 5 × 10ⁿ) la plus
// grande qui tienne dans `maxPx` pixels, selon la préférence d'unités
// (mètres ; pieds, ou pouces pour les petites longueurs).
export interface BarreEchelle {
  largeurPx: number
  longueurM: number
  libelle: string
}

const M_PAR_PIED = 0.3048
const M_PAR_POUCE = 0.0254

const nombre = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 3 })

export function barreEchelle(pxParM: number, unites: SystemeUnites, maxPx = 120): BarreEchelle | null {
  if (!(pxParM > 0) || !Number.isFinite(pxParM)) return null
  let mParUnite = unites === 'imperial' ? M_PAR_PIED : 1
  if (unites === 'imperial' && maxPx / (pxParM * M_PAR_PIED) < 1) mParUnite = M_PAR_POUCE
  const max = maxPx / (pxParM * mParUnite) // longueur maximale, en unités
  const puissance = 10 ** Math.floor(Math.log10(max))
  const longueur = ([5, 2, 1].find((k) => k * puissance <= max) ?? 1) * puissance
  const longueurM = longueur * mParUnite
  let libelle: string
  if (unites === 'imperial') libelle = `${nombre(longueur)} ${mParUnite === M_PAR_POUCE ? 'in' : 'ft'}`
  else if (longueurM < 1) libelle = `${nombre(longueurM * 100)} cm`
  else if (longueurM >= 1000) libelle = `${nombre(longueurM / 1000)} km`
  else libelle = `${nombre(longueurM)} m`
  return { largeurPx: longueurM * pxParM, longueurM, libelle }
}
