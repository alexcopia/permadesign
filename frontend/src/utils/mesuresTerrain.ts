import type { ReliefTerrain, Terrain } from '../api/client'
import { grilleVersLocal, type PointLocal } from './geo'

// Mesures brutes d'un terrain pour sa fiche : emprise (surface, périmètre) dans
// le repère local (mètres est/nord), et lecture du relief importé (altitudes,
// pente moyenne, exposition dominante) à l'intérieur de la parcelle.

type Repere = Pick<Terrain, 'contour' | 'taille_cellule_m' | 'rotation_deg'>

// Contour de la parcelle en mètres locaux, ou null (terrain sans emprise).
export function contourLocal(terrain: Repere): PointLocal[] | null {
  if (!terrain.contour || terrain.contour.length < 3) return null
  return terrain.contour.map(([x, y]) => grilleVersLocal({ x, y }, terrain))
}

// Aire (m²) d'un polygone simple, formule du lacet.
export function aire(points: PointLocal[]): number {
  let s = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    s += a.est * b.nord - b.est * a.nord
  }
  return Math.abs(s) / 2
}

export function longueurCote(a: PointLocal, b: PointLocal): number {
  return Math.hypot(b.est - a.est, b.nord - a.nord)
}

export function perimetre(points: PointLocal[]): number {
  return points.reduce((s, p, i) => s + longueurCote(p, points[(i + 1) % points.length]), 0)
}

// Lancer de rayon (pair/impair).
export function pointDansPolygone(p: PointLocal, poly: PointLocal[]): boolean {
  let dedans = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.nord > p.nord !== b.nord > p.nord) {
      const est = a.est + ((p.nord - a.nord) / (b.nord - a.nord)) * (b.est - a.est)
      if (p.est < est) dedans = !dedans
    }
  }
  return dedans
}

export interface LectureRelief {
  altMin: number
  altMax: number
  altMoyenne: number
  // Pente moyenne (%), moyenne des pentes locales.
  penteMoyennePct: number
  // Azimut (degrés, 0 = nord, sens horaire) vers lequel le terrain descend en
  // moyenne ; null si le terrain est quasi plat (< 1 %).
  expositionDeg: number | null
}

// Lit le relief aux nœuds du MNT situés dans la parcelle (tout le MNT sans
// contour). Gradient par différences centrées.
export function lireRelief(relief: ReliefTerrain, poly: PointLocal[] | null): LectureRelief | null {
  const { mnt, altitudes } = relief
  const { nb_colonnes: nc, nb_lignes: nl, pas_m: pas } = mnt
  const z = (i: number, j: number) => altitudes[i * nc + j]
  let n = 0
  let somme = 0
  let min = Infinity
  let max = -Infinity
  let sommePente = 0
  let nPente = 0
  let gEst = 0
  let gNord = 0
  for (let i = 0; i < nl; i++) {
    for (let j = 0; j < nc; j++) {
      const alt = z(i, j)
      if (!Number.isFinite(alt)) continue
      if (
        poly &&
        !pointDansPolygone(
          {
            est: mnt.origine_est_m + j * pas,
            nord: mnt.origine_nord_m - i * pas,
          },
          poly,
        )
      ) {
        continue
      }
      n++
      somme += alt
      min = Math.min(min, alt)
      max = Math.max(max, alt)
      if (i === 0 || j === 0 || i === nl - 1 || j === nc - 1) continue
      // Ligne 0 au nord : nord croît quand i décroît.
      const dEst = (z(i, j + 1) - z(i, j - 1)) / (2 * pas)
      const dNord = (z(i - 1, j) - z(i + 1, j)) / (2 * pas)
      if (!Number.isFinite(dEst) || !Number.isFinite(dNord)) continue
      sommePente += Math.hypot(dEst, dNord)
      gEst += dEst
      gNord += dNord
      nPente++
    }
  }
  if (n === 0) return null
  const penteMoyennePct = nPente ? (100 * sommePente) / nPente : 0
  const gMoyen = nPente ? Math.hypot(gEst, gNord) / nPente : 0
  // Le terrain descend selon −gradient.
  const azimut = ((Math.atan2(-gEst, -gNord) * 180) / Math.PI + 360) % 360
  return {
    altMin: min,
    altMax: max,
    altMoyenne: somme / n,
    penteMoyennePct,
    expositionDeg: gMoyen * 100 < 1 ? null : azimut,
  }
}

const DIRECTIONS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest']

export function libelleDirection(azimutDeg: number): string {
  return DIRECTIONS[Math.round((((azimutDeg % 360) + 360) % 360) / 45) % 8]
}

// Longueur « ronde » (1, 2, 5 × 10ⁿ) la plus proche par défaut, pour une échelle.
export function longueurRonde(max: number): number {
  const p = 10 ** Math.floor(Math.log10(max))
  return [5, 2, 1].map((k) => k * p).find((v) => v <= max) ?? p
}
