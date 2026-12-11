// Utilitaires de scène 3D (hors composants) : cadrage caméra, conversion de
// points pour les lignes drei.

import type { CameraControls } from '@react-three/drei'
import { Box3, Sphere, Vector3 } from 'three'

import type { PointScene } from './relief'

// Cadre la caméra sur des points de scène. fitToSphere conserve l'azimut et
// l'inclinaison (fitToBox les aligne sur les faces de la boîte : vue rasante).
export function cadrerSurPoints(c: CameraControls | null, points: PointScene[], transition: boolean) {
  if (!c || points.length === 0) return
  const boite = new Box3()
  for (const p of points) boite.expandByPoint(new Vector3(p.x, p.y, p.z))
  const sphere = boite.getBoundingSphere(new Sphere())
  sphere.radius = Math.max(sphere.radius * 1.1, 3)
  void c.fitToSphere(sphere, transition)
}

export function versTuples(points: PointScene[]): [number, number, number][] {
  return points.map((p) => [p.x, p.y, p.z])
}
