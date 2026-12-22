// Bulle éphémère du plan (pur) : textes et position. De loin (palier 4, voir
// lod.ts), un déplacement est refusé et une suppression se remarque à peine :
// une bulle le dit à l'endroit du geste. Affichage : BulleCanvas (HudCanvas.tsx).

import { distance } from './geometrieUtils'
import type { Point2D } from './projection'

// Mouvement (px) à partir duquel un appui sur un élément est une tentative de
// déplacement, et non un simple clic de sélection.
const SEUIL_DEPLACEMENT_PX = 5

// Place à réserver autour de la bulle (px) : demi-largeur, et hauteur au-dessus
// du point visé.
const DEMI_LARGEUR_BULLE = 140
const HAUTEUR_BULLE = 48

export function texteSuppression(nb: number): string {
  return nb > 1
    ? `${nb} éléments supprimés, Ctrl+Z pour annuler`
    : 'Élément supprimé, Ctrl+Z pour annuler'
}

export function tenteDeplacement(depart: Point2D, ecran: Point2D): boolean {
  return distance(depart, ecran) >= SEUIL_DEPLACEMENT_PX
}

// Point d'ancrage de la bulle (elle s'affiche au-dessus) : le point visé, ramené
// dans le canvas près des bords ; au centre s'il n'y en a pas ou s'il est hors
// de l'écran (élément sélectionné puis sorti de la vue).
export function ancrageBulle(cible: Point2D | null, largeur: number, hauteur: number): Point2D {
  const visible =
    cible !== null && cible.x >= 0 && cible.x <= largeur && cible.y >= 0 && cible.y <= hauteur
  if (!visible) return { x: largeur / 2, y: hauteur / 2 }
  const marge = Math.min(DEMI_LARGEUR_BULLE, largeur / 2)
  return {
    x: Math.min(Math.max(cible.x, marge), largeur - marge),
    y: Math.max(cible.y, HAUTEUR_BULLE),
  }
}
