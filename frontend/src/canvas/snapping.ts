// Accrochage (spec 12.4) : actif par défaut, à la grille et aux contours des
// zones existantes ; dérogation ponctuelle via Alt.

import type { Point2D } from './projection'

export const PAS_GRILLE = 0.5
export const SEUIL_CONTOUR = 0.45 // unités de grille

// Réglages d'une carte, en cellules. À l'échelle d'un territoire, une cellule fait des
// dizaines de mètres : l'accrochage à la grille y serait bien trop grossier.
export interface Accrochage {
  pas: number
  seuilContour: number
  // Distance au premier point sous laquelle un clic ferme le polygone.
  fermeture: number
  rayonMin: number
}
export const ACCROCHAGE_TERRAIN: Accrochage = { pas: PAS_GRILLE, seuilContour: SEUIL_CONTOUR, fermeture: 0.5, rayonMin: 0.15 }

const SEUIL_CONTOUR_PX = 10

// Sur un territoire, la souris fait foi : distances jugées à l'écran.
export function accrochageTerritoire(pxParCellule: number): Accrochage {
  return { pas: 0.01, seuilContour: Math.min(SEUIL_CONTOUR, SEUIL_CONTOUR_PX / pxParCellule), fermeture: 0, rayonMin: 0.02 }
}

export function accrocherGrille(p: Point2D, pas = PAS_GRILLE): Point2D {
  return { x: Math.round(p.x / pas) * pas, y: Math.round(p.y / pas) * pas }
}

function plusProcheSurSegment(p: Point2D, a: Point2D, b: Point2D): Point2D {
  const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2
  if (l2 === 0) return a
  let t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2
  t = Math.max(0, Math.min(1, t))
  return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }
}

export function accrocherContours(
  p: Point2D,
  contours: [number, number][][],
  seuil = SEUIL_CONTOUR,
): Point2D | null {
  // Première passe : les sommets, prioritaires sur les arêtes.
  let meilleur: Point2D | null = null
  let meilleureDistance = seuil
  for (const contour of contours) {
    for (const [x, y] of contour) {
      const d = Math.hypot(p.x - x, p.y - y)
      if (d < meilleureDistance) {
        meilleureDistance = d
        meilleur = { x, y }
      }
    }
  }
  if (meilleur) return meilleur

  // Seconde passe : projection sur les arêtes.
  meilleureDistance = seuil
  for (const contour of contours) {
    for (let i = 0; i < contour.length; i++) {
      const a = { x: contour[i][0], y: contour[i][1] }
      const b = {
        x: contour[(i + 1) % contour.length][0],
        y: contour[(i + 1) % contour.length][1],
      }
      const projete = plusProcheSurSegment(p, a, b)
      const d = Math.hypot(p.x - projete.x, p.y - projete.y)
      if (d < meilleureDistance) {
        meilleureDistance = d
        meilleur = projete
      }
    }
  }
  return meilleur
}

export function accrocher(
  p: Point2D,
  contoursZones: [number, number][][],
  desactive: boolean,
  { pas, seuilContour }: Accrochage = ACCROCHAGE_TERRAIN,
): Point2D {
  if (desactive) return p
  const surContour = accrocherContours(p, contoursZones, seuilContour)
  if (surContour) return surContour
  return accrocherGrille(p, pas)
}
