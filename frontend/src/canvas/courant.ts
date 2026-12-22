// Courant des lignes d'eau (ruisseau, canal, fossé, noue, baissière) : triangles
// qui glissent le long du tracé, vers l'aval. Calcul pur, partagé par le plan 2D
// (en pixels d'écran) et la carte 3D (en mètres, sur le relief).

import type { TypeCatalogue } from '../api/client'
import type { Point2D } from './projection'

export const COULEUR_COURANT = 0x24506a

// À l'écran : un triangle tous les PAS_PX, à raison d'un pas toutes les 2 s.
export const PAS_PX = 46
const PERIODE_MS = 2000
// En dessous, le tracé est trop petit à l'écran pour porter un courant lisible.
const LONGUEUR_MIN_PAS = 0.7
const DEMI_LARGEUR_MIN_PX = 3.5
const DEMI_LARGEUR_MAX_PX = 8
// Rapport longueur / demi-largeur d'un triangle.
const ALLONGEMENT = 3.2

// Dénivelé (m) en dessous duquel le relief ne dit pas de quel côté l'eau coule.
const DENIVELE_MIN_M = 0.05
const NB_SONDES = 25

// Le catalogue le dit : tout type rangé dans « Eau » et tracé en ligne.
export function conduitDeLEau(type: TypeCatalogue | undefined): boolean {
  return Boolean(type?.categories_menu.includes('eau'))
}

// Points du tracé régulièrement espacés, extrémités comprises.
export function sonder(points: Point2D[], nb: number): Point2D[] {
  const cumul = [0]
  for (let i = 1; i < points.length; i++) {
    cumul.push(cumul[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y))
  }
  const total = cumul[cumul.length - 1]
  let i = 1
  return Array.from({ length: nb }, (_, k) => {
    const s = (total * k) / (nb - 1)
    while (i < points.length - 1 && cumul[i] < s) i++
    const segment = cumul[i] - cumul[i - 1]
    const t = segment > 0 ? Math.min(1, (s - cumul[i - 1]) / segment) : 0
    return {
      x: points[i - 1].x + t * (points[i].x - points[i - 1].x),
      y: points[i - 1].y + t * (points[i].y - points[i - 1].y),
    }
  })
}

// Tracé orienté de l'amont vers l'aval, ou null si l'eau n'y court pas. L'aval
// est le bout le plus bas (moyenne du cinquième du tracé, le relief est bruité) ;
// à plat ou sans relief, c'est le sens du dessin. Une baissière va vers son
// trop-plein (« A » = premier point) ; sans trop-plein et de niveau, elle retient
// l'eau et l'infiltre.
export function traceVersAval(
  points: Point2D[],
  slug: string,
  altitude: ((p: Point2D) => number) | null,
  tropPlein?: unknown,
): Point2D[] | null {
  if (points.length < 2) return null
  if (slug === 'baissiere' && tropPlein === 'A') return [...points].reverse()
  if (slug === 'baissiere' && tropPlein === 'B') return points
  let chute = 0
  if (altitude) {
    const altitudes = sonder(points, NB_SONDES).map(altitude)
    const bout = NB_SONDES / 5
    const moyenne = (valeurs: number[]) => valeurs.reduce((s, v) => s + v, 0) / valeurs.length
    chute = moyenne(altitudes.slice(0, bout)) - moyenne(altitudes.slice(-bout))
  }
  if (chute <= -DENIVELE_MIN_M) return [...points].reverse()
  if (chute < DENIVELE_MIN_M && slug === 'baissiere') return null
  return points
}

// Avancement du courant dans son pas (0 à 1), commun à toutes les lignes ; figé
// à mi-pas quand les animations sont désactivées.
export function phaseCourant(ms: number, animations: boolean): number {
  return animations ? (ms % PERIODE_MS) / PERIODE_MS : 0.5
}

// Taille d'un triangle selon la demi-largeur (px) de l'ouvrage dessiné à sa
// largeur réelle ; null = simple trait.
export function tailleTriangle(demiRubanPx: number | null): { demiLargeur: number; longueur: number } {
  const demiLargeur = Math.min(Math.max((demiRubanPx ?? 0) / 2, DEMI_LARGEUR_MIN_PX), DEMI_LARGEUR_MAX_PX)
  return { demiLargeur, longueur: demiLargeur * ALLONGEMENT }
}

export interface Fenetre {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

export type Triangle = [Point2D, Point2D, Point2D] // pointe (vers l'aval), puis base

// Triangles du courant le long d'un tracé orienté vers l'aval, un par `pas`,
// limités à la fenêtre visible. Ils naissent et s'effacent aux deux bouts.
export function trianglesCourant(
  trace: Point2D[],
  { pas, phase, demiLargeur, longueur }: { pas: number; phase: number; demiLargeur: number; longueur: number },
  fenetre: Fenetre,
  max = Infinity,
): Triangle[] {
  let total = 0
  for (let i = 1; i < trace.length; i++) total += Math.hypot(trace[i].x - trace[i - 1].x, trace[i].y - trace[i - 1].y)
  if (total < pas * LONGUEUR_MIN_PAS) return []
  const triangles: Triangle[] = []
  let debut = 0
  for (let i = 1; i < trace.length; i++) {
    const a = trace[i - 1]
    const b = trace[i]
    const segment = Math.hypot(b.x - a.x, b.y - a.y)
    const fin = debut + segment
    const horsFenetre =
      Math.max(a.x, b.x) < fenetre.minX ||
      Math.min(a.x, b.x) > fenetre.maxX ||
      Math.max(a.y, b.y) < fenetre.minY ||
      Math.min(a.y, b.y) > fenetre.maxY
    if (segment > 0 && !horsFenetre) {
      const ux = (b.x - a.x) / segment
      const uy = (b.y - a.y) / segment
      for (let k = Math.ceil(debut / pas - phase); (k + phase) * pas < fin; k++) {
        const s = (k + phase) * pas
        const x = a.x + ux * (s - debut)
        const y = a.y + uy * (s - debut)
        if (x < fenetre.minX || x > fenetre.maxX || y < fenetre.minY || y > fenetre.maxY) continue
        const echelle = Math.min(1, (2 * s) / pas, (2 * (total - s)) / pas)
        const l = (longueur * echelle) / 2
        const d = demiLargeur * echelle
        triangles.push([
          { x: x + ux * l, y: y + uy * l },
          { x: x - ux * l - uy * d, y: y - uy * l + ux * d },
          { x: x - ux * l + uy * d, y: y - uy * l - ux * d },
        ])
        if (triangles.length >= max) return triangles
      }
    }
    debut = fin
  }
  return triangles
}
