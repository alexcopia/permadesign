// Helpers de la couche « Topologie » (relief et eau) : lecture d'attributs,
// épaisseur de trait proportionnelle à la pente, flèches de gradient d'une zone
// pentue, et champ de vecteurs de pente dérivé des courbes de niveau.

import type { Point2D } from './projection'

export const PENTE_DEFAUT = 5
export const TYPE_PENTE_DEFAUT = 'directionnelle'

type Attributs = Record<string, unknown> | null | undefined

export function lireNombre(attributs: Attributs, cle: string, defaut: number): number {
  const v = attributs?.[cle]
  return typeof v === 'number' && Number.isFinite(v) ? v : defaut
}

export function lireTexte(attributs: Attributs, cle: string, defaut: string): string {
  const v = attributs?.[cle]
  return typeof v === 'string' && v ? v : defaut
}

// Pente (%) → épaisseur de trait en pixels (bornée), pour flèches de pente et
// vecteurs auto-générés : plus la pente est forte, plus la flèche est épaisse.
export function epaisseurPente(pentePct: number): number {
  return Math.max(1.5, Math.min(12, 1.5 + Math.abs(pentePct) * 0.35))
}

function centroide(points: [number, number][]): Point2D {
  const s = points.reduce((acc, [x, y]) => ({ x: acc.x + x, y: acc.y + y }), { x: 0, y: 0 })
  return { x: s.x / points.length, y: s.y / points.length }
}

// Flèches (en coordonnées monde) indiquant le sens de la pente d'une zone pentue :
// - cuvette      : vers le centre (l'eau converge)
// - colline      : vers l'extérieur (l'eau diverge)
// - directionnelle : faisceau parallèle dans la direction `orientationDeg`
//   (0° = +x monde, sens trigonométrique).
export function flechesZonePentue(
  points: [number, number][],
  typePente: string,
  orientationDeg: number,
): [Point2D, Point2D][] {
  if (points.length < 3) return []
  const c = centroide(points)
  const sommets = points.map(([x, y]) => ({ x, y }))
  const rayonMoyen =
    sommets.reduce((s, p) => s + Math.hypot(p.x - c.x, p.y - c.y), 0) / sommets.length

  if (typePente === 'directionnelle') {
    const th = (orientationDeg * Math.PI) / 180
    const d = { x: Math.cos(th), y: Math.sin(th) }
    const perp = { x: -d.y, y: d.x }
    const L = rayonMoyen * 0.8
    const fleches: [Point2D, Point2D][] = []
    for (const off of [-0.55, 0, 0.55]) {
      const base = { x: c.x + perp.x * off * rayonMoyen, y: c.y + perp.y * off * rayonMoyen }
      fleches.push([
        { x: base.x - d.x * L, y: base.y - d.y * L },
        { x: base.x + d.x * L, y: base.y + d.y * L },
      ])
    }
    return fleches
  }

  // cuvette (vers le centre) / colline (vers l'extérieur) : un rayon par sommet,
  // échantillonné à ~6 flèches au maximum.
  const pas = Math.max(1, Math.floor(sommets.length / 6))
  const fleches: [Point2D, Point2D][] = []
  for (let i = 0; i < sommets.length; i += pas) {
    const v = sommets[i]
    const interne = { x: c.x + (v.x - c.x) * 0.35, y: c.y + (v.y - c.y) * 0.35 }
    const externe = { x: c.x + (v.x - c.x) * 0.85, y: c.y + (v.y - c.y) * 0.85 }
    fleches.push(typePente === 'colline' ? [interne, externe] : [externe, interne])
  }
  return fleches
}

export interface ContourNiveau {
  points: [number, number][] // déjà échantillonnés (coordonnées monde)
  altitude: number
}

export interface VecteurPente {
  a: Point2D
  b: Point2D
  epaisseur: number
}

// Rééchantillonne une polyligne à pas constant (coordonnées monde).
function reechantillonner(points: Point2D[], espacement: number): Point2D[] {
  if (points.length === 0) return []
  const out: Point2D[] = [points[0]]
  let reste = espacement
  for (let i = 1; i < points.length; i++) {
    let a = points[i - 1]
    const b = points[i]
    let seg = Math.hypot(b.x - a.x, b.y - a.y)
    while (seg >= reste) {
      const t = reste / seg
      const np = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
      out.push(np)
      a = np
      seg = Math.hypot(b.x - a.x, b.y - a.y)
      reste = espacement
    }
    reste -= seg
  }
  return out
}

// Champ de vecteurs de pente (coordonnées monde) déduit des courbes de niveau :
// pour chaque point échantillonné d'une courbe, on cherche le point le plus
// proche d'une courbe d'altitude différente ; la flèche descend (haut → bas) et
// son épaisseur croît avec le gradient (Δaltitude / distance horizontale).
export function vecteursPente(
  contours: ContourNiveau[],
  tailleCelluleM: number,
  espacement = 2,
): VecteurPente[] {
  const lignes = contours
    .filter((c) => c.points.length >= 2 && Number.isFinite(c.altitude))
    .map((c) => ({
      altitude: c.altitude,
      pts: reechantillonner(
        c.points.map(([x, y]) => ({ x, y })),
        espacement,
      ),
    }))
  const out: VecteurPente[] = []
  for (let i = 0; i < lignes.length; i++) {
    const src = lignes[i]
    for (const p of src.pts) {
      let best: { q: Point2D; alt: number; d: number } | null = null
      for (let j = 0; j < lignes.length; j++) {
        if (j === i || lignes[j].altitude === src.altitude) continue
        for (const q of lignes[j].pts) {
          const d = Math.hypot(q.x - p.x, q.y - p.y)
          if (!best || d < best.d) best = { q, alt: lignes[j].altitude, d }
        }
      }
      if (!best || best.d === 0) continue
      const versQ = { x: (best.q.x - p.x) / best.d, y: (best.q.y - p.y) / best.d }
      // Sens descendant : vers la courbe voisine si elle est plus basse, sinon
      // dans la direction opposée.
      const descend = best.alt < src.altitude ? versQ : { x: -versQ.x, y: -versQ.y }
      const denivele = Math.abs(best.alt - src.altitude)
      const pentePct = (denivele / (best.d * tailleCelluleM)) * 100
      const L = Math.min(1.0, best.d * 0.45)
      out.push({
        a: p,
        b: { x: p.x + descend.x * L, y: p.y + descend.y * L },
        epaisseur: epaisseurPente(pentePct),
      })
    }
  }
  return out
}
