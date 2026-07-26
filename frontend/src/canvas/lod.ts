// Niveaux de détail au zoom (spec 12.7) : quatre paliers. L'édition reste
// possible tant que la grille (les carrés) est visible, c.-à-d. jusqu'au palier
// 3 inclus ; au palier 4 (plus de grille), lecture seule. Seuils empiriques.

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
  // Édition tant que la grille est affichée (paliers 1-3) ; palier 4 = sans
  // grille visible → lecture seule.
  return palier <= 3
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

// Palier ≥ 3 : les éléments surfaciques/ponctuels sont réduits à leur point
// central. On épargne les zones, et les lignes/courbes (géométrie « ligne »),
// qui gardent leur tracé tant qu'elles sont visibles sur la carte.
export function formeReduiteEnPoint(
  palier: PalierLOD,
  estZone: boolean,
  estLigne = false,
): boolean {
  return palier >= 3 && !estZone && !estLigne
}
