// Projection isométrique 2:1 — fonctions pures, l'état de caméra est toujours
// un paramètre explicite pour que l'inverse reste exacte après pan et zoom.

export interface Camera {
  panX: number
  panY: number
  zoom: number
  // Rotation de la vue en radians, appliquée aux coordonnées monde avant la
  // projection isométrique. Positif = rotation horaire à l'écran.
  rotation: number
}

export interface Point2D {
  x: number
  y: number
}

export const DEMI_LARGEUR_TUILE = 24
export const DEMI_HAUTEUR_TUILE = 12

export const ZOOM_MIN = 0.05
export const ZOOM_MAX = 6

export function mondeVersEcran(pointMonde: Point2D, camera: Camera): Point2D {
  const cos = Math.cos(camera.rotation)
  const sin = Math.sin(camera.rotation)
  const rx = pointMonde.x * cos - pointMonde.y * sin
  const ry = pointMonde.x * sin + pointMonde.y * cos
  return {
    x: (rx - ry) * DEMI_LARGEUR_TUILE * camera.zoom + camera.panX,
    y: (rx + ry) * DEMI_HAUTEUR_TUILE * camera.zoom + camera.panY,
  }
}

export function ecranVersMonde(pointEcran: Point2D, camera: Camera): Point2D {
  const isoX = (pointEcran.x - camera.panX) / (camera.zoom * DEMI_LARGEUR_TUILE)
  const isoY = (pointEcran.y - camera.panY) / (camera.zoom * DEMI_HAUTEUR_TUILE)
  const rx = (isoY + isoX) / 2
  const ry = (isoY - isoX) / 2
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
