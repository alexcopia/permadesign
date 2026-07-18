// Niveaux de détail au zoom (spec 12.7) : quatre paliers, édition possible aux
// paliers 1-2 seulement. Seuils empiriques, ajustables.

export type PalierLOD = 1 | 2 | 3 | 4

export const SEUIL_PALIER_2 = 0.7
export const SEUIL_PALIER_3 = 0.35
export const SEUIL_PALIER_4 = 0.15

export function palierPourZoom(zoom: number): PalierLOD {
  if (zoom >= SEUIL_PALIER_2) return 1
  if (zoom >= SEUIL_PALIER_3) return 2
  if (zoom >= SEUIL_PALIER_4) return 3
  return 4
}

export function editionPossible(palier: PalierLOD): boolean {
  return palier <= 2
}

// Palier 3 : chaque élément réduit à son point central. Palier 4 : seules les
// zones et les guildes (en point) restent visibles.
export function elementVisibleAuPalier(
  palier: PalierLOD,
  estZone: boolean,
  estGuilde: boolean,
): boolean {
  if (palier <= 3) return true
  return estZone || estGuilde
}

export function formeReduiteEnPoint(palier: PalierLOD, estZone: boolean): boolean {
  return palier >= 3 && !estZone
}
