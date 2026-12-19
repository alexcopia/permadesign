// Lignes à largeur réelle (chemin, fossé, noue, baissière, canal) : la ligne
// dessinée a l'épaisseur de l'ouvrage (attribut `largeur_m`), et non une
// épaisseur fixe en pixels. Calcul pur en coordonnées monde (cellules), projeté
// ensuite : la largeur reste juste en vue isométrique comme en plan.

import type { Point2D } from './projection'

// Au-delà, l'angle est trop aigu : le joint est biseauté (pas de pointe infinie).
const RAPPORT_ONGLET_MAX = 3

// Largeur réelle (m) portée par les attributs, ou null si absente / nulle.
export function largeurReelleM(attributs: Record<string, unknown> | null | undefined): number | null {
  const valeur = Number(attributs?.largeur_m)
  return Number.isFinite(valeur) && valeur > 0 ? valeur : null
}

// Demi-largeur en cellules d'une ligne à largeur réelle, ou null.
export function demiLargeurCellules(
  attributs: Record<string, unknown> | null | undefined,
  tailleCelluleM: number | undefined,
): number | null {
  const largeur = largeurReelleM(attributs)
  return largeur && tailleCelluleM && tailleCelluleM > 0 ? largeur / tailleCelluleM / 2 : null
}

// Contour fermé du ruban de demi-largeur `d` autour de la polyligne : bord
// gauche à l'aller, bord droit au retour, joints en onglet (bornés).
export function rubanMonde(points: [number, number][], d: number): Point2D[] {
  const pts: Point2D[] = []
  for (const [x, y] of points) {
    const dernier = pts[pts.length - 1]
    if (!dernier || Math.hypot(x - dernier.x, y - dernier.y) > 1e-9) pts.push({ x, y })
  }
  if (pts.length < 2 || d <= 0) return []

  // Normale gauche unitaire du segment i → i+1.
  const normales = pts.slice(1).map((b, i) => {
    const a = pts[i]
    const l = Math.hypot(b.x - a.x, b.y - a.y)
    return { x: -(b.y - a.y) / l, y: (b.x - a.x) / l }
  })
  const gauche: Point2D[] = []
  const droite: Point2D[] = []
  pts.forEach((p, i) => {
    const n1 = normales[Math.max(0, i - 1)]
    const n2 = normales[Math.min(normales.length - 1, i)]
    let mx = n1.x + n2.x
    let my = n1.y + n2.y
    const lm = Math.hypot(mx, my)
    let longueur = d
    if (lm < 1e-9) {
      // Demi-tour : on garde la normale du segment.
      mx = n1.x
      my = n1.y
    } else {
      mx /= lm
      my /= lm
      longueur = Math.min(d / (mx * n1.x + my * n1.y), d * RAPPORT_ONGLET_MAX)
    }
    gauche.push({ x: p.x + mx * longueur, y: p.y + my * longueur })
    droite.push({ x: p.x - mx * longueur, y: p.y - my * longueur })
  })
  return [...gauche, ...droite.reverse()]
}

// Distance d'un point monde à la polyligne (cellules).
export function distancePolyligne(p: Point2D, points: [number, number][]): number {
  let min = Infinity
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1]
    const [bx, by] = points[i]
    const dx = bx - ax
    const dy = by - ay
    const l2 = dx * dx + dy * dy
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / l2))
    min = Math.min(min, Math.hypot(p.x - (ax + t * dx), p.y - (ay + t * dy)))
  }
  return min
}
