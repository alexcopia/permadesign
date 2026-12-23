// Drapage des éléments sur le relief (projeté) de la scène 3D : surfaces
// triangulées puis subdivisées pour épouser le terrain, et rubans des lignes à
// largeur réelle (mêmes contours que le canvas 2D, canvas/ruban.ts). Fonctions
// pures : tableaux de positions de scène (triangles non indexés), testables
// sous Node sans WebGL.

import { ShapeUtils, Vector2 } from 'three'

import type { ReliefTerrain } from '../api/client'
import type { Point2D } from '../canvas/projection'
import { rubanMonde } from '../canvas/ruban'
import type { PointLocal } from '../utils/geo'
import { altitudeLocale, grilleVersLocalScene, localVersScene, type RepereScene } from './relief'

// Plafond de triangles par élément : au-delà, le pas de subdivision grandit.
const TRIANGLES_MAX = 20000
const PROFONDEUR_MAX = 8

function versScene(
  p: PointLocal,
  relief: ReliefTerrain | null,
  rs: RepereScene,
  decalage: number,
  sortie: number[],
) {
  const altitude = relief ? altitudeLocale(relief, p) : rs.altitudeReference
  const s = localVersScene(p, altitude, rs)
  sortie.push(s.x, s.y + decalage, s.z)
}

function milieu(a: PointLocal, b: PointLocal): PointLocal {
  return { est: (a.est + b.est) / 2, nord: (a.nord + b.nord) / 2 }
}

function distance(a: PointLocal, b: PointLocal): number {
  return Math.hypot(a.est - b.est, a.nord - b.nord)
}

// Subdivise le triangle (4 sous-triangles) jusqu'à des arêtes ≤ pas.
function subdiviser(
  a: PointLocal,
  b: PointLocal,
  c: PointLocal,
  pas: number,
  profondeur: number,
  emettre: (a: PointLocal, b: PointLocal, c: PointLocal) => void,
) {
  if (profondeur >= PROFONDEUR_MAX || Math.max(distance(a, b), distance(b, c), distance(c, a)) <= pas) {
    emettre(a, b, c)
    return
  }
  const ab = milieu(a, b)
  const bc = milieu(b, c)
  const ca = milieu(c, a)
  subdiviser(a, ab, ca, pas, profondeur + 1, emettre)
  subdiviser(ab, b, bc, pas, profondeur + 1, emettre)
  subdiviser(ca, bc, c, pas, profondeur + 1, emettre)
  subdiviser(ab, bc, ca, pas, profondeur + 1, emettre)
}

function aireLocale(pts: PointLocal[]): number {
  let s = 0
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    s += a.est * b.nord - b.est * a.nord
  }
  return Math.abs(s) / 2
}

// Surface (contour de grille fermé, sans point de fermeture dupliqué) drapée :
// triangles de scène à `decalage` m au-dessus du relief, subdivisés au pas
// `pasM` (grandi sur les grandes surfaces).
export function draperSurface(
  contour: Point2D[],
  relief: ReliefTerrain | null,
  rs: RepereScene,
  decalage = 0.03,
  pasM = 0.5,
  trous: Point2D[][] = [],
): Float32Array {
  const locaux = contour.map((p) => grilleVersLocalScene(p, rs))
  if (locaux.length > 3 && distance(locaux[0], locaux[locaux.length - 1]) < 1e-9) locaux.pop()
  if (locaux.length < 3) return new Float32Array()
  const trousLocaux = trous.map((t) => t.map((p) => grilleVersLocalScene(p, rs)))
  const vecteurs = (points: PointLocal[]) => points.map((p) => new Vector2(p.est, p.nord))
  const triangles = ShapeUtils.triangulateShape(vecteurs(locaux), trousLocaux.map(vecteurs))
  const sommets = [...locaux, ...trousLocaux.flat()]
  // Sans relief, le sol est plat : inutile de subdiviser.
  const pas = relief ? Math.max(pasM, Math.sqrt((2 * aireLocale(locaux)) / TRIANGLES_MAX)) : Infinity
  const sortie: number[] = []
  for (const [i, j, k] of triangles) {
    subdiviser(sommets[i], sommets[j], sommets[k], pas, 0, (a, b, c) => {
      versScene(a, relief, rs, decalage, sortie)
      versScene(b, relief, rs, decalage, sortie)
      versScene(c, relief, rs, decalage, sortie)
    })
  }
  return new Float32Array(sortie)
}

// Ruban d'une ligne à largeur réelle (demi-largeur en cellules), drapé :
// bandes de deux triangles, densifiées le long de la ligne au pas `pasM`.
export function draperRuban(
  points: [number, number][],
  demiLargeur: number,
  relief: ReliefTerrain | null,
  rs: RepereScene,
  decalage = 0.04,
  pasM = 0.5,
): Float32Array {
  const ruban = rubanMonde(points, demiLargeur)
  const n = ruban.length / 2
  if (n < 2) return new Float32Array()
  const gauche = ruban.slice(0, n).map((p) => grilleVersLocalScene(p, rs))
  const droite = ruban
    .slice(n)
    .reverse()
    .map((p) => grilleVersLocalScene(p, rs))
  const sortie: number[] = []
  const quad = (a: PointLocal, b: PointLocal, c: PointLocal, d: PointLocal) => {
    for (const p of [a, b, c, c, b, d]) versScene(p, relief, rs, decalage, sortie)
  }
  const interpoler = (a: PointLocal, b: PointLocal, t: number): PointLocal => ({
    est: a.est + (b.est - a.est) * t,
    nord: a.nord + (b.nord - a.nord) * t,
  })
  for (let i = 1; i < n; i++) {
    const longueur = Math.max(distance(gauche[i - 1], gauche[i]), distance(droite[i - 1], droite[i]))
    const pas = relief ? Math.max(1, Math.ceil(longueur / pasM)) : 1
    for (let k = 0; k < pas; k++) {
      const t0 = k / pas
      const t1 = (k + 1) / pas
      quad(
        interpoler(gauche[i - 1], gauche[i], t0),
        interpoler(droite[i - 1], droite[i], t0),
        interpoler(gauche[i - 1], gauche[i], t1),
        interpoler(droite[i - 1], droite[i], t1),
      )
    }
  }
  return new Float32Array(sortie)
}
