// Projection isométrique 2:1 — fonctions pures, l'état de caméra est toujours
// un paramètre explicite pour que l'inverse reste exacte après pan et zoom.

export interface Camera {
  panX: number
  panY: number
  zoom: number
  // Rotation de la vue en radians, appliquée aux coordonnées monde avant la
  // projection isométrique. Positif = rotation horaire à l'écran.
  rotation: number
  // Vue « plan » (orthographique, du dessus) au lieu de la projection
  // isométrique : les deux axes du monde sont projetés à la même échelle, sans
  // l'aplatissement vertical 2:1. Absent/false = vue isométrique.
  plan?: boolean
}

export interface Point2D {
  x: number
  y: number
}

export const DEMI_LARGEUR_TUILE = 24
export const DEMI_HAUTEUR_TUILE = 12

// Échelle écran (px par cellule) de la vue plan, alignée sur la largeur d'une
// tuile isométrique pour que la bascule ne change pas l'échelle horizontale.
export const ECHELLE_PLAN = 2 * DEMI_LARGEUR_TUILE

// Un terrain de 30 ha tient à l'écran, avec des cellules de 40 cm.
export const ZOOM_MIN = 0.008
export const ZOOM_MAX = 6

export function mondeVersEcran(pointMonde: Point2D, camera: Camera): Point2D {
  const cos = Math.cos(camera.rotation)
  const sin = Math.sin(camera.rotation)
  const rx = pointMonde.x * cos - pointMonde.y * sin
  const ry = pointMonde.x * sin + pointMonde.y * cos
  if (camera.plan) {
    // Vue du dessus : projection orthographique, cellules carrées.
    return {
      x: rx * ECHELLE_PLAN * camera.zoom + camera.panX,
      y: ry * ECHELLE_PLAN * camera.zoom + camera.panY,
    }
  }
  return {
    x: (rx - ry) * DEMI_LARGEUR_TUILE * camera.zoom + camera.panX,
    y: (rx + ry) * DEMI_HAUTEUR_TUILE * camera.zoom + camera.panY,
  }
}

export function ecranVersMonde(pointEcran: Point2D, camera: Camera): Point2D {
  let rx: number
  let ry: number
  if (camera.plan) {
    rx = (pointEcran.x - camera.panX) / (camera.zoom * ECHELLE_PLAN)
    ry = (pointEcran.y - camera.panY) / (camera.zoom * ECHELLE_PLAN)
  } else {
    const isoX = (pointEcran.x - camera.panX) / (camera.zoom * DEMI_LARGEUR_TUILE)
    const isoY = (pointEcran.y - camera.panY) / (camera.zoom * DEMI_HAUTEUR_TUILE)
    rx = (isoY + isoX) / 2
    ry = (isoY - isoX) / 2
  }
  const cos = Math.cos(-camera.rotation)
  const sin = Math.sin(-camera.rotation)
  return { x: rx * cos - ry * sin, y: rx * sin + ry * cos }
}

// Zoom multiplicatif qui garde fixe le point du monde situé sous le curseur.
export function zoomerVersPoint(camera: Camera, pointEcran: Point2D, facteur: number): Camera {
  const monde = ecranVersMonde(pointEcran, camera)
  const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, camera.zoom * facteur))
  const apres = mondeVersEcran(monde, { ...camera, zoom })
  return {
    ...camera,
    zoom,
    panX: camera.panX + (pointEcran.x - apres.x),
    panY: camera.panY + (pointEcran.y - apres.y),
  }
}

// Direction à l'écran (vecteur, translation ignorée) d'un vecteur du monde,
// selon la caméra. Sert à orienter la boussole : l'angle du résultat donne la
// direction du nord projetée dans la vue isométrique (et sa rotation).
export function directionEcran(vecteurMonde: Point2D, camera: Camera): Point2D {
  const origine = mondeVersEcran({ x: 0, y: 0 }, camera)
  const extremite = mondeVersEcran(vecteurMonde, camera)
  return { x: extremite.x - origine.x, y: extremite.y - origine.y }
}

// Caméra (rotation nulle) qui cadre l'ensemble des points du monde dans une
// zone de `largeur`×`hauteur` pixels, avec une marge.
export function cadrer(
  pointsMonde: Point2D[],
  largeur: number,
  hauteur: number,
  plan = false,
): Camera {
  const base: Camera = { panX: 0, panY: 0, zoom: 1, rotation: 0, plan }
  const ecran = pointsMonde.map((p) => mondeVersEcran(p, base))
  const xs = ecran.map((p) => p.x)
  const ys = ecran.map((p) => p.y)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const bw = Math.max(1, maxX - minX)
  const bh = Math.max(1, maxY - minY)
  const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, 0.85 * Math.min(largeur / bw, hauteur / bh)))
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  return { zoom, rotation: 0, panX: largeur / 2 - cx * zoom, panY: hauteur / 2 - cy * zoom, plan }
}

// Rotation qui garde fixe le point du monde situé sous le pivot écran.
export function tournerAutourPoint(
  camera: Camera,
  pivotEcran: Point2D,
  deltaRotation: number,
): Camera {
  const monde = ecranVersMonde(pivotEcran, camera)
  const rotation = camera.rotation + deltaRotation
  const apres = mondeVersEcran(monde, { ...camera, rotation })
  return {
    ...camera,
    rotation,
    panX: camera.panX + (pivotEcran.x - apres.x),
    panY: camera.panY + (pivotEcran.y - apres.y),
  }
}
