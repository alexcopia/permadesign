import { describe, expect, it } from 'vitest'

import type { Terrain } from '../api/client'
import { formatterGps, grilleVersGps } from './geo'

const TERRAIN: Terrain = {
  id: 1,
  nom: 'T',
  ancrage_lat: 47.6866,
  ancrage_lon: -0.8724,
  taille_cellule_m: 0.4,
  rotation_deg: 0,
  contour: null,
  owner_id: null,
}

describe('grille -> GPS (spec 3.2)', () => {
  it('la grille (0,0) correspond à l’ancrage', () => {
    const gps = grilleVersGps({ x: 0, y: 0 }, TERRAIN)
    expect(gps.lat).toBeCloseTo(TERRAIN.ancrage_lat, 9)
    expect(gps.lon).toBeCloseTo(TERRAIN.ancrage_lon, 9)
  })

  it('est -> +x (longitude croît), nord -> -y (latitude croît)', () => {
    const est = grilleVersGps({ x: 10, y: 0 }, TERRAIN)
    expect(est.lon).toBeGreaterThan(TERRAIN.ancrage_lon)
    expect(est.lat).toBeCloseTo(TERRAIN.ancrage_lat, 9)
    const nord = grilleVersGps({ x: 0, y: -10 }, TERRAIN)
    expect(nord.lat).toBeGreaterThan(TERRAIN.ancrage_lat)
    expect(nord.lon).toBeCloseTo(TERRAIN.ancrage_lon, 9)
  })

  it('inverse cohérent avec l’échelle métrique (110540 m/deg lat)', () => {
    // 25 cellules de 0,4 m vers le nord = 10 m = 10/110540 degrés de latitude.
    const gps = grilleVersGps({ x: 0, y: -25 }, TERRAIN)
    expect(gps.lat - TERRAIN.ancrage_lat).toBeCloseTo(10 / 110540, 9)
  })

  it('formate en décimal signé à 5 décimales', () => {
    expect(formatterGps({ lat: 47.686601, lon: -0.87243 })).toBe('47.68660, -0.87243')
  })
})
