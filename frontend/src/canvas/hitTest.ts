import type { ElementScenario, Geometrie } from '../api/client'
import { arrondir, deplacerSommet, distance } from './geometrieUtils'
import { type Camera, mondeVersEcran, type Point2D } from './projection'

// Détection de pointage centralisée : les clics repassent par la projection
// inverse côté appelant, puis on teste ici en monde ou en écran selon la forme.

const SEUIL_ECRAN_PX = 12

function pointDansPolygone(p: Point2D, points: [number, number][]): boolean {
  let dedans = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i]
    const [xj, yj] = points[j]
    if (yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi) {
      dedans = !dedans
    }
  }
  return dedans
}

function distanceAuSegment(p: Point2D, a: Point2D, b: Point2D): number {
  const longueur2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2
  if (longueur2 === 0) return distance(p, a)
  let t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / longueur2
  t = Math.max(0, Math.min(1, t))
  return distance(p, { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) })
}

function geometrieTouchee(
  geometrie: Geometrie,
  monde: Point2D,
  ecran: Point2D,
  camera: Camera,
): boolean {
  switch (geometrie.type) {
    case 'point': {
      const p = mondeVersEcran({ x: geometrie.x, y: geometrie.y }, camera)
      return distance(ecran, p) <= SEUIL_ECRAN_PX + 4
    }
    case 'cercle':
      return (
        distance(monde, { x: geometrie.centre_x, y: geometrie.centre_y }) <= geometrie.rayon
      )
    case 'ellipse': {
      // Point dans l'ellipse : on repasse dans le repère propre de l'ellipse.
      const dx = monde.x - geometrie.centre_x
      const dy = monde.y - geometrie.centre_y
      const cos = Math.cos(-(geometrie.rotation ?? 0))
      const sin = Math.sin(-(geometrie.rotation ?? 0))
      const lx = dx * cos - dy * sin
      const ly = dx * sin + dy * cos
      return (lx / geometrie.rayon_x) ** 2 + (ly / geometrie.rayon_y) ** 2 <= 1
    }
    case 'polygone':
      return pointDansPolygone(monde, geometrie.points)
    case 'ligne': {
      const points = geometrie.points.map(([x, y]) => mondeVersEcran({ x, y }, camera))
      for (let i = 1; i < points.length; i++) {
        if (distanceAuSegment(ecran, points[i - 1], points[i]) <= SEUIL_ECRAN_PX) return true
      }
      return false
    }
  }
}

// Éléments attendus triés en profondeur (arrière → avant) : on teste de l'avant vers l'arrière.
export function elementSousCurseur(
  elementsTries: ElementScenario[],
  monde: Point2D,
  ecran: Point2D,
  camera: Camera,
): ElementScenario | null {
  for (let i = elementsTries.length - 1; i >= 0; i--) {
    if (geometrieTouchee(elementsTries[i].geometrie, monde, ecran, camera)) {
      return elementsTries[i]
    }
  }
  return null
}

export type Poignee =
  | { type: 'rayon' }
  | { type: 'rayon_x' }
  | { type: 'rayon_y' }
  | { type: 'sommet'; index: number }

export function poigneesPour(geometrie: Geometrie): { poignee: Poignee; position: Point2D }[] {
  switch (geometrie.type) {
    case 'point':
      return []
    case 'cercle':
      return [
        {
          poignee: { type: 'rayon' },
          position: { x: geometrie.centre_x + geometrie.rayon, y: geometrie.centre_y },
        },
      ]
    case 'ellipse': {
      const rotation = geometrie.rotation ?? 0
      const cos = Math.cos(rotation)
      const sin = Math.sin(rotation)
      return [
        {
          poignee: { type: 'rayon_x' },
          position: {
            x: geometrie.centre_x + geometrie.rayon_x * cos,
            y: geometrie.centre_y + geometrie.rayon_x * sin,
          },
        },
        {
          poignee: { type: 'rayon_y' },
          position: {
            x: geometrie.centre_x - geometrie.rayon_y * sin,
            y: geometrie.centre_y + geometrie.rayon_y * cos,
          },
        },
      ]
    }
    case 'polygone':
    case 'ligne':
      return geometrie.points.map(([x, y], index) => ({
        poignee: { type: 'sommet', index },
        position: { x, y },
      }))
  }
}

// Applique le déplacement d'une poignée à la géométrie : rayon pour le cercle,
// grand rayon + orientation ou petit rayon pour l'ellipse, sommet pour le reste.
export function appliquerPoignee(
  geometrie: Geometrie,
  poignee: Poignee,
  monde: Point2D,
): Geometrie {
  switch (poignee.type) {
    case 'rayon': {
      if (geometrie.type !== 'cercle') return geometrie
      const rayon = distance({ x: geometrie.centre_x, y: geometrie.centre_y }, monde)
      return { ...geometrie, rayon: Math.max(0.15, arrondir(rayon)) }
    }
    case 'rayon_x': {
      if (geometrie.type !== 'ellipse') return geometrie
      const dx = monde.x - geometrie.centre_x
      const dy = monde.y - geometrie.centre_y
      return {
        ...geometrie,
        rayon_x: Math.max(0.15, arrondir(Math.hypot(dx, dy))),
        rotation: arrondir(Math.atan2(dy, dx)),
      }
    }
    case 'rayon_y': {
      if (geometrie.type !== 'ellipse') return geometrie
      const rayon = distance({ x: geometrie.centre_x, y: geometrie.centre_y }, monde)
      return { ...geometrie, rayon_y: Math.max(0.15, arrondir(rayon)) }
    }
    case 'sommet':
      return deplacerSommet(geometrie, poignee.index, {
        x: arrondir(monde.x),
        y: arrondir(monde.y),
      })
  }
}

export function poigneeSousCurseur(
  geometrie: Geometrie,
  ecran: Point2D,
  camera: Camera,
): Poignee | null {
  for (const { poignee, position } of poigneesPour(geometrie)) {
    if (distance(ecran, mondeVersEcran(position, camera)) <= SEUIL_ECRAN_PX) return poignee
  }
  return null
}
