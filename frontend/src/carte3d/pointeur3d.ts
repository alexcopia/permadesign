// Pointeur de la carte 3D : passage écran ↔ monde (grille) à travers la caméra
// et le relief. Le clic est lancé comme un rayon depuis la caméra et posé sur
// le relief (marche le long du rayon + dichotomie, sans parcourir le
// maillage : assez rapide pour suivre le pointeur pendant un glisser), avec
// repli sur le plan de référence (sol plat, ou rayon qui manque le relief).
// Les interactions 2D (pose, accrochage, tests de clic, poignées) s'appliquent
// ensuite telles quelles, en coordonnées de grille. Fonctions pures.

import { type Camera, Raycaster, Vector2, Vector3 } from 'three'

import type { ReliefTerrain } from '../api/client'
import type { Projecteur } from '../canvas/hitTest'
import type { Point2D } from '../canvas/projection'
import { altitudeLocale, grilleVersScene, type PointScene, type RepereScene, sceneVersGrille } from './relief'

export interface TailleEcran {
  largeur: number
  hauteur: number
}

// Nombre maximal de pas de la marche le long du rayon.
const PAS_MAX = 4000

// Hauteur de scène du relief au point de scène (X, Z).
function hauteurScene(relief: ReliefTerrain, x: number, z: number, rs: RepereScene): number {
  const t = rs.translation ?? { est: 0, nord: 0 }
  const altitude = altitudeLocale(relief, { est: x - t.est, nord: -z - t.nord })
  return (altitude - rs.altitudeReference) * rs.exageration
}

// Intersection du rayon (origine, direction normalisée) avec le relief, ou
// avec le plan Y = 0 sans relief. Null si le rayon ne descend pas vers le sol.
export function rayonSurRelief(
  origine: PointScene,
  direction: PointScene,
  relief: ReliefTerrain | null,
  rs: RepereScene,
): PointScene | null {
  const surPlan = (y: number): PointScene | null => {
    if (Math.abs(direction.y) < 1e-9) return null
    const t = (y - origine.y) / direction.y
    if (t <= 0) return null
    return { x: origine.x + direction.x * t, y, z: origine.z + direction.z * t }
  }
  if (!relief) return surPlan(0)
  const { mnt } = relief
  const yMax = (mnt.alt_max - rs.altitudeReference) * rs.exageration
  const yMin = (mnt.alt_min - rs.altitudeReference) * rs.exageration
  const au = (t: number): PointScene => ({
    x: origine.x + direction.x * t,
    y: origine.y + direction.y * t,
    z: origine.z + direction.z * t,
  })
  const ecart = (t: number) => {
    const p = au(t)
    return p.y - hauteurScene(relief, p.x, p.z, rs)
  }
  // Tranche [t0, t1] du rayon comprise entre les altitudes extrêmes du relief.
  let t0 = 0
  let t1: number
  if (Math.abs(direction.y) < 1e-9) {
    t1 = mnt.pas_m * PAS_MAX
  } else {
    const tHaut = (yMax - origine.y) / direction.y
    const tBas = (yMin - origine.y) / direction.y
    t0 = Math.max(0, Math.min(tHaut, tBas))
    t1 = Math.max(tHaut, tBas)
    if (t1 <= 0) return surPlan(0)
  }
  // Pas horizontal ≈ demi-maille du MNT, borné en nombre.
  const horizontal = Math.hypot(direction.x, direction.z)
  const etendue = Math.max(t1 - t0, 1e-3)
  const pas = Math.min(Math.max(mnt.pas_m / 2 / Math.max(horizontal, 1e-6), etendue / PAS_MAX), etendue / 8)
  let precedent = t0
  if (ecart(t0) <= 0) return au(t0)
  for (let t = t0 + pas; t <= t1 + pas; t += pas) {
    if (ecart(t) <= 0) {
      // Dichotomie entre le dernier point au-dessus et le premier dessous.
      let a = precedent
      let b = t
      for (let k = 0; k < 40; k++) {
        const m = (a + b) / 2
        if (ecart(m) > 0) a = m
        else b = m
      }
      return au(b)
    }
    precedent = t
  }
  return surPlan(0)
}

// Rayon de la caméra passant par le point écran (px, origine en haut à gauche).
export function rayonCamera(camera: Camera, ecran: Point2D, taille: TailleEcran) {
  const raycaster = new Raycaster()
  raycaster.setFromCamera(
    new Vector2((ecran.x / taille.largeur) * 2 - 1, -(ecran.y / taille.hauteur) * 2 + 1),
    camera,
  )
  const { origin, direction } = raycaster.ray
  return { origine: { x: origin.x, y: origin.y, z: origin.z }, direction: { x: direction.x, y: direction.y, z: direction.z } }
}

export interface PointSol {
  monde: Point2D // coordonnées de grille
  scene: PointScene
}

// Point écran → point du sol (grille + scène), ou null (ciel).
export function ecranVersSol(
  camera: Camera,
  ecran: Point2D,
  taille: TailleEcran,
  relief: ReliefTerrain | null,
  rs: RepereScene,
): PointSol | null {
  if (taille.largeur <= 0 || taille.hauteur <= 0) return null
  const { origine, direction } = rayonCamera(camera, ecran, taille)
  const scene = rayonSurRelief(origine, direction, relief, rs)
  if (!scene) return null
  return { monde: sceneVersGrille(scene.x, scene.z, rs), scene }
}

// Projection monde (grille, posé sur le relief) → écran (px) : les tests de
// clic à seuil en pixels de canvas/hitTest.ts s'appliquent ainsi en 3D. Les
// points derrière la caméra sont rejetés au loin.
export function projecteur3D(
  camera: Camera,
  taille: TailleEcran,
  relief: ReliefTerrain | null,
  rs: RepereScene,
): Projecteur {
  const v = new Vector3()
  return (monde: Point2D) => {
    const s = grilleVersScene(monde, relief, rs)
    v.set(s.x, s.y, s.z).project(camera)
    if (v.z > 1) return { x: -1e6, y: -1e6 }
    return { x: ((v.x + 1) / 2) * taille.largeur, y: ((1 - v.y) / 2) * taille.hauteur }
  }
}
