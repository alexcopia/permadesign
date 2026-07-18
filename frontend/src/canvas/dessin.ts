import type { Graphics } from 'pixi.js'

import type { Geometrie } from '../api/client'
import { contourPolygoneArrondi } from './geometrieUtils'
import { COULEUR_SELECTION, type IconeType } from './iconRegistry'
import { type Camera, mondeVersEcran, type Point2D } from './projection'

// Routines de dessin partagées entre les éléments posés et les aperçus de pose.

export function projeterEllipse(
  centre: Point2D,
  rayonX: number,
  rayonY: number,
  rotation: number,
  camera: Camera,
  segments = 40,
): Point2D[] {
  const cos = Math.cos(rotation)
  const sin = Math.sin(rotation)
  const points: Point2D[] = []
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2
    const lx = Math.cos(angle) * rayonX
    const ly = Math.sin(angle) * rayonY
    points.push(
      mondeVersEcran(
        { x: centre.x + lx * cos - ly * sin, y: centre.y + lx * sin + ly * cos },
        camera,
      ),
    )
  }
  return points
}

export function projeterCercle(
  centre: Point2D,
  rayon: number,
  camera: Camera,
  segments = 40,
): Point2D[] {
  return projeterEllipse(centre, rayon, rayon, 0, camera, segments)
}

export function tracerPolyligne(g: Graphics, points: Point2D[], fermer = false) {
  if (points.length === 0) return
  g.moveTo(points[0].x, points[0].y)
  for (let i = 1; i < points.length; i++) g.lineTo(points[i].x, points[i].y)
  if (fermer) g.closePath()
}

export function tracerPolylignePointillee(g: Graphics, points: Point2D[], dash = 8, gap = 6) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const longueur = Math.hypot(b.x - a.x, b.y - a.y)
    if (longueur === 0) continue
    const ux = (b.x - a.x) / longueur
    const uy = (b.y - a.y) / longueur
    let parcouru = 0
    while (parcouru < longueur) {
      const fin = Math.min(parcouru + dash, longueur)
      g.moveTo(a.x + ux * parcouru, a.y + uy * parcouru)
      g.lineTo(a.x + ux * fin, a.y + uy * fin)
      parcouru = fin + gap
    }
  }
}

export function dessinerGeometrie(
  g: Graphics,
  geometrie: Geometrie,
  icone: IconeType,
  camera: Camera,
  selectionnee: boolean,
) {
  const contour = selectionnee ? 3 : 1.5
  const couleurContour = selectionnee ? COULEUR_SELECTION : icone.couleurContour

  switch (geometrie.type) {
    case 'point': {
      const p = mondeVersEcran({ x: geometrie.x, y: geometrie.y }, camera)
      const r = 9 * Math.sqrt(camera.zoom)
      g.circle(p.x, p.y, r)
      g.fill(icone.couleur)
      g.stroke({ width: contour, color: couleurContour })
      return
    }
    case 'cercle': {
      const points = projeterCercle(
        { x: geometrie.centre_x, y: geometrie.centre_y },
        geometrie.rayon,
        camera,
      )
      tracerPolyligne(g, points, true)
      g.fill({ color: icone.couleur, alpha: 0.55 })
      g.stroke({ width: contour, color: couleurContour })
      return
    }
    case 'ellipse': {
      const points = projeterEllipse(
        { x: geometrie.centre_x, y: geometrie.centre_y },
        geometrie.rayon_x,
        geometrie.rayon_y,
        geometrie.rotation ?? 0,
        camera,
      )
      tracerPolyligne(g, points, true)
      g.fill({ color: icone.couleur, alpha: 0.55 })
      g.stroke({ width: contour, color: couleurContour })
      return
    }
    case 'polygone': {
      const contourMonde = contourPolygoneArrondi(geometrie.points, geometrie.rayon_angles ?? 0)
      const points = contourMonde.map((p) => mondeVersEcran(p, camera))
      tracerPolyligne(g, points, true)
      g.fill({ color: icone.couleur, alpha: 0.55 })
      g.stroke({ width: contour, color: couleurContour })
      return
    }
    case 'ligne': {
      const points = geometrie.points.map(([x, y]) => mondeVersEcran({ x, y }, camera))
      if (icone.pointille) {
        tracerPolylignePointillee(g, points)
      } else {
        tracerPolyligne(g, points)
      }
      g.stroke({ width: Math.max(contour, 3), color: selectionnee ? COULEUR_SELECTION : icone.couleur })
      return
    }
  }
}
