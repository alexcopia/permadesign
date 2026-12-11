import type { Terrain } from '../api/client'
import type { Point2D } from '../canvas/projection'

// Repères géographiques d'un terrain (spec 3.2) : grille ↔ local ↔ GPS.
// Miroir exact de backend/app/services/reperes.py.
// - Grille : cellules de conception (géométries des éléments).
// - Local : mètres est/nord depuis l'ancrage (repère du MNT), projection
//   équirectangulaire locale — suffisante à l'échelle d'un terrain.
// `rotation_deg` oriente la grille par rapport au nord, même convention que la
// boussole : dans la grille, nord = (sin t, −cos t) et est = (cos t, sin t). À
// rotation nulle : est → +x, nord → −y.

const M_PAR_DEG_LAT = 110540 // mètres par degré de latitude (approx.)
const mParDegLon = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180)

type Repere = Pick<Terrain, 'taille_cellule_m' | 'rotation_deg'>
type Ancrage = Pick<Terrain, 'ancrage_lat' | 'ancrage_lon'>

export interface PointLocal {
  est: number
  nord: number
}

export function grilleVersLocal(p: Point2D, terrain: Repere): PointLocal {
  const t = ((terrain.rotation_deg ?? 0) * Math.PI) / 180
  const gx = p.x * terrain.taille_cellule_m
  const gy = p.y * terrain.taille_cellule_m
  return { est: gx * Math.cos(t) + gy * Math.sin(t), nord: gx * Math.sin(t) - gy * Math.cos(t) }
}

export function localVersGrille({ est, nord }: PointLocal, terrain: Repere): Point2D {
  const t = ((terrain.rotation_deg ?? 0) * Math.PI) / 180
  return {
    x: (est * Math.cos(t) + nord * Math.sin(t)) / terrain.taille_cellule_m,
    y: (est * Math.sin(t) - nord * Math.cos(t)) / terrain.taille_cellule_m,
  }
}

export function localVersGps({ est, nord }: PointLocal, terrain: Ancrage): { lat: number; lon: number } {
  return {
    lat: terrain.ancrage_lat + nord / M_PAR_DEG_LAT,
    lon: terrain.ancrage_lon + est / mParDegLon(terrain.ancrage_lat),
  }
}

// Point de grille → GPS (approximatif, suffisant pour situer un point).
export function grilleVersGps(point: Point2D, terrain: Terrain): { lat: number; lon: number } {
  return localVersGps(grilleVersLocal(point, terrain), terrain)
}

// Format compact décimal signé (approximatif), ex. "47.68660, -0.87240".
export function formatterGps({ lat, lon }: { lat: number; lon: number }): string {
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`
}
