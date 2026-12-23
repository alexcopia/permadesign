import type { ElementScenario, FluxScenario, Geometrie } from '../api/client'
import { arrondir, deplacerSommet, distance, pointsAffichage } from './geometrieUtils'
import type { Point2D } from './projection'
import { demiLargeurCellules, distancePolyligne } from './ruban'

const SEUIL_ECRAN_PX = 12

// Projection monde (grille) → écran (px) fournie par le moteur de rendu : les
// tests à seuil en pixels (points, traits, poignées) en dépendent, les tests de
// surface (cercle, ellipse, polygone) se font en coordonnées monde.
export type Projecteur = (monde: Point2D) => Point2D

export function pointDansPolygone(p: Point2D, points: [number, number][]): boolean {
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

// `demiLargeur` (cellules) : ligne à largeur réelle, touchée sur tout son ruban.
export function geometrieTouchee(
  geometrie: Geometrie,
  monde: Point2D,
  ecran: Point2D,
  projeter: Projecteur,
  demiLargeur: number | null = null,
): boolean {
  switch (geometrie.type) {
    case 'point': {
      const p = projeter({ x: geometrie.x, y: geometrie.y })
      return distance(ecran, p) <= SEUIL_ECRAN_PX + 4
    }
    case 'cercle':
      return distance(monde, { x: geometrie.centre_x, y: geometrie.centre_y }) <= geometrie.rayon
    case 'ellipse': {
      const dx = monde.x - geometrie.centre_x
      const dy = monde.y - geometrie.centre_y
      const cos = Math.cos(-(geometrie.rotation ?? 0))
      const sin = Math.sin(-(geometrie.rotation ?? 0))
      const lx = dx * cos - dy * sin
      const ly = dx * sin + dy * cos
      return (lx / geometrie.rayon_x) ** 2 + (ly / geometrie.rayon_y) ** 2 <= 1
    }
    case 'polygone':
      return (
        pointDansPolygone(monde, geometrie.points) &&
        !geometrie.trous?.some((trou) => pointDansPolygone(monde, trou))
      )
    case 'ligne': {
      if (demiLargeur && distancePolyligne(monde, pointsAffichage(geometrie)) <= demiLargeur) {
        return true
      }
      const points = pointsAffichage(geometrie).map(([x, y]) => projeter({ x, y }))
      for (let i = 1; i < points.length; i++) {
        if (distanceAuSegment(ecran, points[i - 1], points[i]) <= SEUIL_ECRAN_PX) return true
      }
      return false
    }
  }
}

// Éléments attendus triés en profondeur (arrière → avant) : test avant → arrière.
// Un élément ponctuel l'emporte sur une ligne qui passe devant lui (la source
// d'un ruisseau) : la ligne reste accessible sur tout le reste de son tracé.
export function elementSousCurseur(
  elementsTries: ElementScenario[],
  monde: Point2D,
  ecran: Point2D,
  projeter: Projecteur,
  tailleCelluleM?: number,
): ElementScenario | null {
  let ligne: ElementScenario | null = null
  for (let i = elementsTries.length - 1; i >= 0; i--) {
    const e = elementsTries[i]
    if (ligne && e.geometrie.type !== 'point') continue
    if (geometrieTouchee(e.geometrie, monde, ecran, projeter, demiLargeurCellules(e.attributs, tailleCelluleM))) {
      if (e.geometrie.type !== 'ligne') return e
      ligne = e
    }
  }
  return ligne
}

// Flèche de flux sous le curseur : distance aux segments du tracé projeté.
export function fluxSousCurseur(
  fluxAvecTraces: { flux: FluxScenario; trace: Point2D[] }[],
  ecran: Point2D,
): FluxScenario | null {
  for (const { flux, trace } of fluxAvecTraces) {
    for (let i = 1; i < trace.length; i++) {
      if (distanceAuSegment(ecran, trace[i - 1], trace[i]) <= SEUIL_ECRAN_PX - 2) return flux
    }
  }
  return null
}

// Arête (du polygone de contrôle) sous le curseur, pour l'insertion de sommet
// par double-clic (spec 12.8). Retourne l'index de l'arête [i, i+1].
export function areteSousCurseur(
  geometrie: Geometrie,
  ecran: Point2D,
  projeter: Projecteur,
): number | null {
  if (geometrie.type !== 'polygone' && geometrie.type !== 'ligne') return null
  const points = geometrie.points.map(([x, y]) => projeter({ x, y }))
  const nb = geometrie.type === 'polygone' ? points.length : points.length - 1
  for (let i = 0; i < nb; i++) {
    if (distanceAuSegment(ecran, points[i], points[(i + 1) % points.length]) <= SEUIL_ECRAN_PX) {
      return i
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

export function poigneeSousCurseur(
  geometrie: Geometrie,
  ecran: Point2D,
  projeter: Projecteur,
): Poignee | null {
  for (const { poignee, position } of poigneesPour(geometrie)) {
    if (distance(ecran, projeter(position)) <= SEUIL_ECRAN_PX) return poignee
  }
  return null
}

export function appliquerPoignee(geometrie: Geometrie, poignee: Poignee, monde: Point2D): Geometrie {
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
