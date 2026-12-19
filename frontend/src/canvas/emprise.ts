// Emprise du terrain sur le canvas : contour de parcelle (coordonnées de grille)
// ou, à défaut, un carré fixe. Sert au dessin du sol/grille, au cadrage caméra
// et à la délimitation du menu contextuel.

import { pointDansPolygone } from './hitTest'
import { type Camera, ecranVersMonde, type Point2D } from './projection'

export const TAILLE_GRILLE_DEFAUT = 24

export type Contour = [number, number][]

export interface Emprise {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

// Contour de parcelle exploitable (au moins 3 sommets), sinon null.
export function contourParcelle(contour: number[][] | null | undefined): Contour | null {
  return contour && contour.length >= 3 ? (contour as Contour) : null
}

export function calculerEmprise(contour: Contour | null): Emprise {
  if (!contour) return { minX: 0, maxX: TAILLE_GRILLE_DEFAUT, minY: 0, maxY: TAILLE_GRILLE_DEFAUT }
  return {
    minX: Math.min(...contour.map((p) => p[0])),
    maxX: Math.max(...contour.map((p) => p[0])),
    minY: Math.min(...contour.map((p) => p[1])),
    maxY: Math.max(...contour.map((p) => p[1])),
  }
}

// Partie de l'emprise visible dans un écran largeur × hauteur (rectangle
// englobant des quatre coins ramenés au monde, élargi d'une cellule) ; null si
// le terrain est hors champ. Limite le tracé de la grille à ce qui est vu : avec
// de petites cellules (0,4 m), l'emprise entière compte des milliers de lignes.
export function empriseVisible(
  emprise: Emprise,
  camera: Camera,
  largeur: number,
  hauteur: number,
): Emprise | null {
  const coins = [
    { x: 0, y: 0 },
    { x: largeur, y: 0 },
    { x: 0, y: hauteur },
    { x: largeur, y: hauteur },
  ].map((p) => ecranVersMonde(p, camera))
  const visible = {
    minX: Math.max(emprise.minX, Math.min(...coins.map((p) => p.x)) - 1),
    maxX: Math.min(emprise.maxX, Math.max(...coins.map((p) => p.x)) + 1),
    minY: Math.max(emprise.minY, Math.min(...coins.map((p) => p.y)) - 1),
    maxY: Math.min(emprise.maxY, Math.max(...coins.map((p) => p.y)) + 1),
  }
  return visible.minX <= visible.maxX && visible.minY <= visible.maxY ? visible : null
}

// Sommets du sol : contour de parcelle, ou rectangle d'emprise par défaut.
export function sommetsSol(contour: Contour | null, emprise: Emprise): Contour {
  const { minX, maxX, minY, maxY } = emprise
  return (
    contour ?? [
      [minX, minY],
      [maxX, minY],
      [maxX, maxY],
      [minX, maxY],
    ]
  )
}

// Points d'emprise servant au cadrage caméra.
export function pointsEmprise(contour: Contour | null, emprise: Emprise): Point2D[] {
  return sommetsSol(contour, emprise).map(([x, y]) => ({ x, y }))
}

// Le point (monde) est-il dans l'emprise du terrain ?
export function dansEmprise(p: Point2D, contour: Contour | null, emprise: Emprise): boolean {
  if (contour) return pointDansPolygone(p, contour)
  const { minX, maxX, minY, maxY } = emprise
  return p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY
}
