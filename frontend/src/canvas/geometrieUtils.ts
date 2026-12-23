import type { Geometrie } from '../api/client'
import { echantillonnerLigne } from './courbe'
import type { Point2D } from './projection'

// Au dix-millième de cellule : au mieux du millimètre sur un terrain, et sous le
// centimètre sur un territoire, dont les cellules font des dizaines de mètres.
export const arrondir = (v: number) => Math.round(v * 1e4) / 1e4

export function pointsAffichage(geometrie: Geometrie): [number, number][] {
  // Points effectivement dessinés/calculés : la courbe est échantillonnée.
  if (geometrie.type === 'ligne') {
    return echantillonnerLigne(geometrie.points, geometrie.mode ?? 'angulaire')
  }
  if (geometrie.type === 'polygone') return geometrie.points
  return []
}

type Anneau = [number, number][]

// Contour d'un polygone, puis ses trous.
export function anneaux(geometrie: Extract<Geometrie, { type: 'polygone' }>): Anneau[] {
  return [geometrie.points, ...(geometrie.trous ?? [])]
}

// Point de la surface le plus proche du milieu, à la hauteur de `p` : `p` s'il n'est
// pas dans un trou, sinon le milieu du plus large passage à côté.
function horsDesTrous(p: Point2D, bords: Anneau[]): Point2D {
  const croisements = bords
    .flatMap((points) =>
      points.flatMap(([x, y], i) => {
        const [xp, yp] = points[(i + points.length - 1) % points.length]
        return y > p.y !== yp > p.y ? [x + ((xp - x) * (p.y - y)) / (yp - y)] : []
      }),
    )
    .sort((a, b) => a - b)
  let choisi: [number, number] | null = null
  for (let i = 0; i + 1 < croisements.length; i += 2) {
    const [a, b] = [croisements[i], croisements[i + 1]]
    if (a <= p.x && p.x <= b) return p
    if (!choisi || b - a > choisi[1] - choisi[0]) choisi = [a, b]
  }
  return choisi ? { x: (choisi[0] + choisi[1]) / 2, y: p.y } : p
}

export function pointReference(geometrie: Geometrie): Point2D {
  switch (geometrie.type) {
    case 'point':
      return { x: geometrie.x, y: geometrie.y }
    case 'cercle':
    case 'ellipse':
      return { x: geometrie.centre_x, y: geometrie.centre_y }
    case 'polygone': {
      const points = geometrie.points
      const somme = points.reduce((acc, [x, y]) => ({ x: acc.x + x, y: acc.y + y }), { x: 0, y: 0 })
      const milieu = { x: somme.x / points.length, y: somme.y / points.length }
      return geometrie.trous?.length ? horsDesTrous(milieu, anneaux(geometrie)) : milieu
    }
    case 'ligne': {
      // Milieu à mi-longueur de la polyligne échantillonnée (spec 7.1).
      const points = pointsAffichage(geometrie)
      const total = longueurPolyligne(points)
      let parcouru = 0
      for (let i = 1; i < points.length; i++) {
        const seg = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
        if (parcouru + seg >= total / 2) {
          const t = seg === 0 ? 0 : (total / 2 - parcouru) / seg
          return {
            x: points[i - 1][0] + t * (points[i][0] - points[i - 1][0]),
            y: points[i - 1][1] + t * (points[i][1] - points[i - 1][1]),
          }
        }
        parcouru += seg
      }
      return { x: points[0][0], y: points[0][1] }
    }
  }
}

export function translater(geometrie: Geometrie, dx: number, dy: number): Geometrie {
  switch (geometrie.type) {
    case 'point':
      return { ...geometrie, x: geometrie.x + dx, y: geometrie.y + dy }
    case 'cercle':
    case 'ellipse':
      return { ...geometrie, centre_x: geometrie.centre_x + dx, centre_y: geometrie.centre_y + dy }
    case 'polygone':
    case 'ligne': {
      const decaler = (points: Anneau) => points.map(([x, y]) => [x + dx, y + dy] as [number, number])
      const points = decaler(geometrie.points)
      return geometrie.type === 'polygone' && geometrie.trous
        ? { ...geometrie, points, trous: geometrie.trous.map(decaler) }
        : { ...geometrie, points }
    }
  }
}

export function deplacerSommet(geometrie: Geometrie, index: number, position: Point2D): Geometrie {
  if (geometrie.type !== 'polygone' && geometrie.type !== 'ligne') return geometrie
  const points = geometrie.points.map((p, i) =>
    i === index ? ([position.x, position.y] as [number, number]) : p,
  )
  return { ...geometrie, points }
}

// Ajout / suppression de sommets après le tracé initial (spec 12.8).
export function ajouterSommet(geometrie: Geometrie, indexArete: number, position: Point2D): Geometrie {
  if (geometrie.type !== 'polygone' && geometrie.type !== 'ligne') return geometrie
  const points = [...geometrie.points]
  points.splice(indexArete + 1, 0, [arrondir(position.x), arrondir(position.y)])
  return { ...geometrie, points }
}

export function supprimerSommet(geometrie: Geometrie, index: number): Geometrie {
  if (geometrie.type !== 'polygone' && geometrie.type !== 'ligne') return geometrie
  const minimum = geometrie.type === 'polygone' ? 3 : 2
  if (geometrie.points.length <= minimum) return geometrie
  return { ...geometrie, points: geometrie.points.filter((_, i) => i !== index) }
}

export function distance(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

export function longueurPolyligne(points: [number, number][]): number {
  let total = 0
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
  }
  return total
}

// Aire d'un polygone par la formule du lacet (shoelace).
export function airePolygone(points: Point2D[]): number {
  let somme = 0
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    somme += points[j].x * points[i].y - points[i].x * points[j].y
  }
  return Math.abs(somme) / 2
}

export type Mesure = { type: 'aire' | 'longueur'; valeur: number }

export function mesureGeometrie(geometrie: Geometrie): Mesure | null {
  switch (geometrie.type) {
    case 'point':
      return null
    case 'cercle':
      return { type: 'aire', valeur: Math.PI * geometrie.rayon ** 2 }
    case 'ellipse':
      return { type: 'aire', valeur: Math.PI * geometrie.rayon_x * geometrie.rayon_y }
    case 'polygone':
      return {
        type: 'aire',
        valeur: (geometrie.trous ?? []).reduce(
          (aire, trou) => aire - airePolygone(trou.map(([x, y]) => ({ x, y }))),
          airePolygone(contourPolygoneArrondi(geometrie.points, geometrie.rayon_angles ?? 0)),
        ),
      }
    case 'ligne':
      return { type: 'longueur', valeur: longueurPolyligne(pointsAffichage(geometrie)) }
  }
}

export function formatterMesure(mesure: Mesure, tailleCelluleM: number): string {
  const valeur =
    mesure.type === 'aire' ? mesure.valeur * tailleCelluleM ** 2 : mesure.valeur * tailleCelluleM
  const texte = valeur.toLocaleString('fr-FR', { maximumFractionDigits: valeur < 10 ? 2 : 1 })
  return `${texte} ${mesure.type === 'aire' ? 'm²' : 'm'}`
}

// Contour d'un polygone à angles arrondis, en coordonnées monde : chaque angle
// est remplacé par une courbe de Bézier quadratique dont les tangentes partent
// à `rayon` du sommet (borné à la moitié de chaque arête adjacente).
export function contourPolygoneArrondi(
  points: [number, number][],
  rayon: number,
  segmentsParAngle = 6,
): Point2D[] {
  if (rayon <= 0 || points.length < 3) return points.map(([x, y]) => ({ x, y }))
  const n = points.length
  const resultat: Point2D[] = []
  for (let i = 0; i < n; i++) {
    const [px, py] = points[i]
    const [ax, ay] = points[(i - 1 + n) % n]
    const [bx, by] = points[(i + 1) % n]
    const l1 = Math.hypot(ax - px, ay - py)
    const l2 = Math.hypot(bx - px, by - py)
    if (l1 === 0 || l2 === 0) {
      resultat.push({ x: px, y: py })
      continue
    }
    const t1 = Math.min(rayon, l1 / 2)
    const t2 = Math.min(rayon, l2 / 2)
    const p1 = { x: px + ((ax - px) / l1) * t1, y: py + ((ay - py) / l1) * t1 }
    const p2 = { x: px + ((bx - px) / l2) * t2, y: py + ((by - py) / l2) * t2 }
    for (let s = 0; s <= segmentsParAngle; s++) {
      const u = s / segmentsParAngle
      const a = (1 - u) ** 2
      const b = 2 * (1 - u) * u
      const c = u ** 2
      resultat.push({ x: a * p1.x + b * px + c * p2.x, y: a * p1.y + b * py + c * p2.y })
    }
  }
  return resultat
}

// Contour d'une ellipse (rotation en radians), en coordonnées monde.
export function contourEllipse(
  centre: Point2D,
  rayonX: number,
  rayonY: number,
  rotation: number,
  segments = 40,
): Point2D[] {
  const cos = Math.cos(rotation)
  const sin = Math.sin(rotation)
  const points: Point2D[] = []
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2
    const lx = Math.cos(angle) * rayonX
    const ly = Math.sin(angle) * rayonY
    points.push({ x: centre.x + lx * cos - ly * sin, y: centre.y + lx * sin + ly * cos })
  }
  return points
}

// Contour effectivement dessiné d'une géométrie, en coordonnées monde : un
// point, le pourtour échantillonné d'un cercle/ellipse, le polygone avec ses
// angles arrondis, ou la ligne (courbe échantillonnée). Base de tout rendu
// (projection iso, drapage 3D).
export function contourMonde(geometrie: Geometrie): Point2D[] {
  switch (geometrie.type) {
    case 'point':
      return [{ x: geometrie.x, y: geometrie.y }]
    case 'cercle':
      return contourEllipse({ x: geometrie.centre_x, y: geometrie.centre_y }, geometrie.rayon, geometrie.rayon, 0)
    case 'ellipse':
      return contourEllipse(
        { x: geometrie.centre_x, y: geometrie.centre_y },
        geometrie.rayon_x,
        geometrie.rayon_y,
        geometrie.rotation ?? 0,
      )
    case 'polygone':
      return contourPolygoneArrondi(geometrie.points, geometrie.rayon_angles ?? 0)
    case 'ligne':
      return pointsAffichage(geometrie).map(([x, y]) => ({ x, y }))
  }
}
