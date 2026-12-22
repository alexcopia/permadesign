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

// Plan 2D trop éloigné pour éditer à la souris (la 3D n'a pas cette limite).
export function vueTropLoin({ moteur3D, camera }: { moteur3D: boolean; camera: { zoom: number } }): boolean {
  return !moteur3D && !editionPossible(palierPourZoom(camera.zoom))
}

// Une zone peut couvrir plusieurs hectares : elle se dessine et se remodèle à
// toute distance.
export function editableDeLoin(type: { est_zone?: string | null } | undefined): boolean {
  return type?.est_zone != null
}

// Taille à l'écran (px) à partir de laquelle un élément garde sa forme aux
// paliers éloignés : la réduction ne concerne que les petits éléments (une
// mare de 30 m reste une mare, un récupérateur d'eau devient un point).
export const TAILLE_FORME_LISIBLE_PX = 24

// Palier 3 : petits éléments réduits à leur point central. Palier 4 : seules
// les zones, les guildes (en point) et les éléments encore lisibles
// (`tailleEcranPx` ≥ seuil) restent visibles.
export function elementVisibleAuPalier(
  palier: PalierLOD,
  estZone: boolean,
  estGuilde: boolean,
  tailleEcranPx = 0,
): boolean {
  if (palier <= 3) return true
  return estZone || estGuilde || tailleEcranPx >= TAILLE_FORME_LISIBLE_PX
}

// Palier ≥ 3 : les petits éléments surfaciques/ponctuels sont réduits à leur
// point central. On épargne les zones, les lignes/courbes (géométrie
// « ligne », qui gardent leur tracé tant qu'elles sont visibles) et les formes
// assez grandes à l'écran pour rester lisibles.
export function formeReduiteEnPoint(
  palier: PalierLOD,
  estZone: boolean,
  estLigne = false,
  tailleEcranPx = 0,
): boolean {
  return palier >= 3 && !estZone && !estLigne && tailleEcranPx < TAILLE_FORME_LISIBLE_PX
}
