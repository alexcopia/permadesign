// Édition des limites d'un terrain : opérations pures sur le polygone (en
// coordonnées de grille) et sur la translation d'ensemble (mètres est/nord).

import type { Point2D } from '../canvas/projection'
import type { PointLocal } from '../utils/geo'

export const NB_SOMMETS_MIN = 3

export interface EtatLimites {
  sommets: Point2D[]
  translation: PointLocal // déplacement d'ensemble ; à éviter (voir LimitesUpdate)
}

// Insère un sommet au milieu de l'arête [i, i+1] ; renvoie l'indice du nouveau sommet.
export function insererMilieu(sommets: Point2D[], i: number): { sommets: Point2D[]; indice: number } {
  const a = sommets[i]
  const b = sommets[(i + 1) % sommets.length]
  const milieu = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  return { sommets: [...sommets.slice(0, i + 1), milieu, ...sommets.slice(i + 1)], indice: i + 1 }
}

// Retire le sommet i (refusé sous le minimum de 3 sommets : renvoie null).
export function supprimerSommet(sommets: Point2D[], i: number): Point2D[] | null {
  if (sommets.length <= NB_SOMMETS_MIN) return null
  return sommets.filter((_, k) => k !== i)
}

export function deplacerSommet(sommets: Point2D[], i: number, p: Point2D): Point2D[] {
  return sommets.map((s, k) => (k === i ? p : s))
}

// Milieux des arêtes (poignées d'insertion).
export function milieux(sommets: Point2D[]): Point2D[] {
  return sommets.map((a, i) => {
    const b = sommets[(i + 1) % sommets.length]
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  })
}

// Surface (m²) du polygone de grille, formule du lacet.
export function surfaceM2(sommets: Point2D[], tailleCelluleM: number): number {
  let double = 0
  for (let i = 0; i < sommets.length; i++) {
    const a = sommets[i]
    const b = sommets[(i + 1) % sommets.length]
    double += a.x * b.y - b.x * a.y
  }
  return (Math.abs(double) / 2) * tailleCelluleM * tailleCelluleM
}

export function translationNulle(t: PointLocal): boolean {
  return Math.abs(t.est) < 1e-3 && Math.abs(t.nord) < 1e-3
}

export function memesLimites(a: EtatLimites, b: EtatLimites): boolean {
  return (
    a.sommets.length === b.sommets.length &&
    a.sommets.every((p, i) => p.x === b.sommets[i].x && p.y === b.sommets[i].y) &&
    a.translation.est === b.translation.est &&
    a.translation.nord === b.translation.nord
  )
}
