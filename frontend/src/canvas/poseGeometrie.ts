// Géométries construites pendant la pose d'un élément (paradigme city-builder,
// spec 12.1) : aperçu suivant le curseur, géométrie finale au dernier clic, et
// valeurs par défaut des types topographiques. Fonctions pures.

import type { ElementCreate, Geometrie, TypeCatalogue } from '../api/client'
import type { OutilArme } from '../state/uiStore'
import { arrondir } from './geometrieUtils'
import type { Point2D } from './projection'
import { PENTE_DEFAUT, TYPE_PENTE_DEFAUT } from './topo'

export type Trace = [number, number][]

// Rayon minimal d'un cercle/ellipse posé (en cellules) ; en deçà, le clic est
// ignoré pour éviter les formes dégénérées.
export const RAYON_MIN_POSE = 0.15
// Écart minimal entre les deux coins d'un rectangle posé.
const COTE_MIN_RECTANGLE = 0.2
// Rapport petit axe / grand axe d'une ellipse à la pose.
const RAPPORT_ELLIPSE = 0.6
const RAYON_ANGLES_ZONE_PENTUE = 1.0

// La mare est posée avec des angles arrondis.
export const rayonAnglesPose = (type: string) => (type === 'mare' ? 0.6 : 0)

// Injecte les valeurs par défaut des types topo à la pose : les zones pentues et
// flèches de pente doivent toujours porter une pente (indication obligatoire) et
// la zone pentue est arrondie par défaut.
export function appliquerDefautsTopo(data: ElementCreate): ElementCreate {
  if (data.type_catalogue === 'zone_pentue') {
    const geometrie =
      data.geometrie.type === 'polygone' && !((data.geometrie.rayon_angles ?? 0) > 0)
        ? { ...data.geometrie, rayon_angles: RAYON_ANGLES_ZONE_PENTUE }
        : data.geometrie
    return {
      ...data,
      geometrie,
      attributs: {
        pente_pct: PENTE_DEFAUT,
        type_pente: TYPE_PENTE_DEFAUT,
        orientation_deg: 0,
        ...(data.attributs ?? {}),
      },
    }
  }
  if (data.type_catalogue === 'fleche_pente') {
    return { ...data, attributs: { pente_pct: PENTE_DEFAUT, ...(data.attributs ?? {}) } }
  }
  return data
}

// Cercle ou ellipse défini par son centre et le point courant (rayon = distance,
// orientation de l'ellipse = direction du point). `arrondi` : valeurs stockées.
export function cercleOuEllipse(
  primitive: 'cercle' | 'ellipse',
  centre: [number, number],
  point: Point2D,
  arrondi: boolean,
): Geometrie {
  const [cx, cy] = centre
  const dx = point.x - cx
  const dy = point.y - cy
  const r = (v: number) => (arrondi ? arrondir(v) : v)
  const rayon = arrondi ? Math.hypot(dx, dy) : Math.max(RAYON_MIN_POSE, Math.hypot(dx, dy))
  if (primitive === 'cercle') return { type: 'cercle', centre_x: cx, centre_y: cy, rayon: r(rayon) }
  return {
    type: 'ellipse',
    centre_x: cx,
    centre_y: cy,
    rayon_x: r(rayon),
    rayon_y: arrondi ? Math.max(RAYON_MIN_POSE, r(rayon * RAPPORT_ELLIPSE)) : rayon * RAPPORT_ELLIPSE,
    rotation: r(Math.atan2(dy, dx)),
  }
}

// Rectangle (types à pose rectangulaire) entre un premier coin et le point
// courant. `pointArrondi` : coin accroché/arrondi utilisé pour la pose finale.
export function rectangle(
  coin: [number, number],
  monde: Point2D,
  pointArrondi?: [number, number],
): Geometrie {
  const [x1, y1] = coin
  let x2 = monde.x
  let y2 = monde.y
  if (pointArrondi) {
    x2 = Math.abs(monde.x - x1) < COTE_MIN_RECTANGLE ? x1 + COTE_MIN_RECTANGLE : pointArrondi[0]
    y2 = Math.abs(monde.y - y1) < COTE_MIN_RECTANGLE ? y1 + COTE_MIN_RECTANGLE : pointArrondi[1]
  }
  return {
    type: 'polygone',
    points: [
      [x1, y1],
      [x2, y1],
      [x2, y2],
      [x1, y2],
    ],
    rayon_angles: 0,
  }
}

// Géométrie d'aperçu de la pose en cours (suit le curseur), ou null si rien à
// prévisualiser (point, ou pas assez de points posés).
export function geometrieEnCoursDePose(
  outil: OutilArme,
  type: TypeCatalogue | undefined,
  trace: Trace,
  curseur: Point2D,
): Geometrie | null {
  switch (outil.primitive) {
    case 'point':
      return null
    case 'cercle':
    case 'ellipse':
      if (trace.length === 0) return null
      return cercleOuEllipse(outil.primitive, trace[0], curseur, false)
    case 'polygone':
      if (type?.pose_rectangulaire) {
        if (trace.length !== 1) return null
        return rectangle(trace[0], curseur)
      }
      if (trace.length < 2) return null
      return {
        type: 'polygone',
        points: [...trace, [curseur.x, curseur.y]],
        rayon_angles: rayonAnglesPose(outil.type),
      }
    case 'ligne':
      if (trace.length === 0) return null
      return { type: 'ligne', points: [...trace, [curseur.x, curseur.y]], mode: 'angulaire' }
  }
  return null
}

// Géométrie finale d'un tracé multi-points terminé (Entrée, fermeture ou
// Ctrl+clic), ou null si le tracé est insuffisant.
export function geometrieTraceTerminee(outil: OutilArme, trace: Trace): Geometrie | null {
  if (outil.primitive === 'polygone' && trace.length >= 3) {
    return { type: 'polygone', points: trace, rayon_angles: rayonAnglesPose(outil.type) }
  }
  if (outil.primitive === 'ligne' && trace.length >= 2) {
    return { type: 'ligne', points: trace, mode: 'angulaire' }
  }
  return null
}
