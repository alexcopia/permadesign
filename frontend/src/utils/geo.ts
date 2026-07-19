import type { Terrain } from '../api/client'
import type { Point2D } from '../canvas/projection'

const M_PAR_DEG_LAT = 110540 // mètres par degré de latitude (approx.)

// Inverse de la conversion GPS -> grille du backend (services/terrains.py) :
// projection locale équirectangulaire autour de l'ancrage (grille (0,0)), est
// -> +x, nord -> -y. Résultat approximatif, suffisant pour situer un point.
export function grilleVersGps(point: Point2D, terrain: Terrain): { lat: number; lon: number } {
  const estM = point.x * terrain.taille_cellule_m
  const nordM = -point.y * terrain.taille_cellule_m
  const mParDegLon = 111320 * Math.cos((terrain.ancrage_lat * Math.PI) / 180)
  return {
    lat: terrain.ancrage_lat + nordM / M_PAR_DEG_LAT,
    lon: terrain.ancrage_lon + estM / mParDegLon,
  }
}

// Format compact décimal signé (approximatif), ex. "47.68660, -0.87240".
export function formatterGps({ lat, lon }: { lat: number; lon: number }): string {
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`
}
