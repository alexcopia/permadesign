// Baissières (spec 6.6) : repères de piquetage, sens de l'eau, pentes inversées
// et chemin du trop-plein vers la baissière suivante. Calcul pur, partagé par le
// plan 2D, la carte 3D et la fiche.

import type { ElementScenario, Geometrie, ReliefTerrain, Terrain } from '../api/client'
import { sonder } from '../canvas/courant'
import { contourMonde } from '../canvas/geometrieUtils'
import type { Point2D } from '../canvas/projection'
import { altitudeLocale, deltaPatch, type PatchDeltas } from './altitude'
import { grilleVersLocal, type PointLocal } from './geo'

export const BAISSIERE = 'baissiere'
export const ZONE_BAISSIERES = 'zone_baissieres'

// Réglages de la zone dont le changement retrace ses baissières.
export const REGLAGES_TRACE = ['denivele_m', 'espacement_m', 'pente_pct']

// Lissage du sol, le même qu'au tracé automatique (trace_baissieres.SIGMA_M) : le
// micro-relief s'efface au creusement et ne vaut pas une alerte.
const SIGMA_SOL_M = 2
const PAS_SOL_M = 1
const RAYON_NOYAU = 5 // en pas : 2,5 sigma

// Remontée (m) à partir de laquelle l'eau est vraiment retenue.
export const TOLERANCE_REMONTEE_M = 0.05
const PAS_SONDE_M = 1
const SONDES_MAX = 400

// Chemin du trop-plein.
const PAS_DESCENTE_M = 0.5
const DESCENTE_MAX_M = 60
const FLECHE_SEULE_M = 3
const GRADIENT_MIN = 1e-4

// En deçà de ce retrait vers l'amont, la baissière est droite : point clé au milieu.
const RETRAIT_MIN_M = 0.5

export type Altitude = (p: Point2D) => number

// --- Sol --------------------------------------------------------------------

// Altitude lissée du sol où l'on creuse : relief initial et terrassements (les
// autres ouvrages, dont les baissières elles-mêmes, ne sont pas le sol). Calculée
// à la demande, par nœuds de 1 m gardés en mémoire.
export function creerSolLisse(relief: ReliefTerrain, terrassements: PatchDeltas[], terrain: Terrain): Altitude {
  const brut = ({ est, nord }: PointLocal) =>
    terrassements.reduce((z, p) => z + deltaPatch(p, est, nord), altitudeLocale(relief, { est, nord }))
  const noyau: [number, number, number][] = []
  let somme = 0
  for (let i = -RAYON_NOYAU; i <= RAYON_NOYAU; i++)
    for (let j = -RAYON_NOYAU; j <= RAYON_NOYAU; j++) {
      const poids = Math.exp(-((i * i + j * j) * PAS_SOL_M ** 2) / (2 * SIGMA_SOL_M ** 2))
      noyau.push([i * PAS_SOL_M, j * PAS_SOL_M, poids])
      somme += poids
    }
  const noeuds = new Map<string, number>()
  const noeud = (i: number, j: number) => {
    const cle = `${i},${j}`
    let z = noeuds.get(cle)
    if (z === undefined) {
      z = noyau.reduce((s, [de, dn, w]) => s + w * brut({ est: i * PAS_SOL_M + de, nord: j * PAS_SOL_M + dn }), 0) / somme
      noeuds.set(cle, z)
    }
    return z
  }
  return (p) => {
    const { est, nord } = grilleVersLocal(p, terrain)
    const i = Math.floor(est / PAS_SOL_M)
    const j = Math.floor(nord / PAS_SOL_M)
    const te = est / PAS_SOL_M - i
    const tn = nord / PAS_SOL_M - j
    return (
      (noeud(i, j) * (1 - te) + noeud(i + 1, j) * te) * (1 - tn) +
      (noeud(i, j + 1) * (1 - te) + noeud(i + 1, j + 1) * te) * tn
    )
  }
}

// --- Repères ----------------------------------------------------------------

export interface Reperes {
  bs: string // la baissière
  kp: string // son point clé
  klA: string // ses extrémités
  klB: string
}

export function reperesBaissiere(
  element: Pick<ElementScenario, 'type_catalogue'> & Partial<Pick<ElementScenario, 'attributs'>>,
): Reperes | null {
  const n = Number(element.attributs?.numero)
  if (element.type_catalogue !== BAISSIERE || !Number.isInteger(n) || n < 1) return null
  return { bs: `BS${n}`, kp: `KP${n}`, klA: `KL${2 * n - 1}`, klB: `KL${2 * n}` }
}

// Nom affiché d'un élément : le sien, sinon son repère (baissière), sinon son type.
export function nomAffiche(
  element: Pick<ElementScenario, 'nom' | 'type_catalogue' | 'attributs'>,
  libelleType: string | undefined,
): string {
  return element.nom || reperesBaissiere(element)?.bs || libelleType || element.type_catalogue
}

// --- Description ------------------------------------------------------------

export interface PenteInversee {
  milieu: Point2D
  monteeM: number
  longueurM: number
}

export interface Baissiere {
  id: number
  reperes: Reperes | null
  a: Point2D
  b: Point2D
  pointCle: Point2D
  longueurM: number
  tropPlein: 'A' | 'B' | null
  // Pente moyenne vers la sortie, en % ; null sans relief.
  pentePct: number | null
  pentesInversees: PenteInversee[]
}

const lireTropPlein = (attributs: Record<string, unknown> | null | undefined) =>
  attributs?.trop_plein === 'A' || attributs?.trop_plein === 'B' ? attributs.trop_plein : null

const longueur = (points: Point2D[]) =>
  points.reduce((l, p, i) => (i ? l + Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) : 0), 0)

// Portions où le sol remonte dans le sens du tracé (de l'amont vers la sortie).
export function pentesInversees(sondes: Point2D[], altitudes: number[], pasM: number): PenteInversee[] {
  const portions: PenteInversee[] = []
  let bas = 0
  let haut = 0
  const clore = () => {
    const montee = altitudes[haut] - altitudes[bas]
    if (montee <= TOLERANCE_REMONTEE_M) return
    portions.push({ milieu: sondes[Math.round((bas + haut) / 2)], monteeM: montee, longueurM: (haut - bas) * pasM })
  }
  for (let i = 1; i < altitudes.length; i++) {
    if (altitudes[i] > altitudes[haut]) haut = i
    const redescendu = altitudes[i] < altitudes[haut] - TOLERANCE_REMONTEE_M
    if (altitudes[i] < altitudes[bas] || redescendu) {
      clore()
      bas = haut = i
    }
  }
  clore()
  return portions
}

// Point clé : là où le tracé rentre le plus vers l'amont (fond du vallon, par où
// l'eau arrive) ; le milieu si la baissière est droite ou le relief inconnu.
function pointCle(sondes: Point2D[], sol: Altitude | null, tailleCelluleM: number): Point2D {
  const milieu = sondes[Math.floor(sondes.length / 2)]
  const a = sondes[0]
  const b = sondes[sondes.length - 1]
  const corde = Math.hypot(b.x - a.x, b.y - a.y)
  if (!sol || corde === 0) return milieu
  const n = { x: -(b.y - a.y) / corde, y: (b.x - a.x) / corde }
  const pas = 1 / tailleCelluleM
  const versN = sondes.reduce(
    (s, p) => s + sol({ x: p.x + n.x * pas, y: p.y + n.y * pas }) - sol({ x: p.x - n.x * pas, y: p.y - n.y * pas }),
    0,
  )
  const signe = versN >= 0 ? 1 : -1
  const retrait = (p: Point2D) => signe * ((p.x - a.x) * n.x + (p.y - a.y) * n.y)
  const cle = sondes.reduce((m, p) => (retrait(p) > retrait(m) ? p : m), a)
  return retrait(cle) * tailleCelluleM >= RETRAIT_MIN_M ? cle : milieu
}

export function decrireBaissiere(
  element: ElementScenario,
  geometrie: Geometrie,
  sol: Altitude | null,
  tailleCelluleM: number,
): Baissiere | null {
  if (element.type_catalogue !== BAISSIERE || geometrie.type !== 'ligne') return null
  const points = contourMonde(geometrie)
  const longueurM = longueur(points) * tailleCelluleM
  if (points.length < 2 || longueurM === 0) return null
  const nb = Math.min(Math.max(Math.ceil(longueurM / PAS_SONDE_M) + 1, 9), SONDES_MAX)
  const sondes = sonder(points, nb)
  const tropPlein = lireTropPlein(element.attributs)
  let pentePct: number | null = null
  let inversees: PenteInversee[] = []
  if (sol) {
    const altitudes = sondes.map(sol)
    // Sans trop-plein choisi, l'eau va au bout le plus bas.
    const versA = tropPlein ? tropPlein === 'A' : altitudes[0] < altitudes[nb - 1]
    if (versA) altitudes.reverse()
    pentePct = (100 * (altitudes[0] - altitudes[nb - 1])) / longueurM
    inversees = pentesInversees(versA ? [...sondes].reverse() : sondes, altitudes, longueurM / (nb - 1))
  }
  return {
    id: element.id,
    reperes: reperesBaissiere(element),
    a: points[0],
    b: points[points.length - 1],
    pointCle: pointCle(sondes, sol, tailleCelluleM),
    longueurM,
    tropPlein,
    pentePct,
    pentesInversees: inversees,
  }
}

// En dessous (%), une baissière est de niveau pour l'œil comme pour l'eau.
const PENTE_DE_NIVEAU_PCT = 0.2

const nombre = (v: number, decimales: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: decimales })

// Constat de pente, d'après le relief.
export function textePente({ pentePct, tropPlein }: Baissiere): string {
  if (pentePct === null) return 'Pente inconnue (relief non importé)'
  if (Math.abs(pentePct) < PENTE_DE_NIVEAU_PCT) return 'De niveau'
  const vers = tropPlein ? 'vers le trop-plein' : 'd’un bout à l’autre'
  return pentePct > 0 ? `Pente de ${nombre(pentePct, 1)} % ${vers}` : `Trop-plein plus haut que l’autre bout (${nombre(-pentePct, 1)} %)`
}

export const textePenteInversee = ({ monteeM, longueurM }: PenteInversee) =>
  `Pente inversée : le terrain remonte de ${nombre(monteeM * 100, 0)} cm sur ${nombre(longueurM, 0)} m`

// --- Cascade ----------------------------------------------------------------

export interface Cascade {
  // Du trop-plein à la baissière suivante, ou premiers mètres de la descente.
  chemin: Point2D[]
  versId: number | null
}

interface Cible {
  id: number
  points: Point2D[]
  portee: number // cellules
  minX: number
  maxX: number
  minY: number
  maxY: number
}

function plusProche(p: Point2D, points: Point2D[]): { point: Point2D; distance: number } {
  let mieux = { point: points[0], distance: Infinity }
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2
    const t = l2 ? Math.min(1, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2)) : 0
    const q = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }
    const d = Math.hypot(p.x - q.x, p.y - q.y)
    if (d < mieux.distance) mieux = { point: q, distance: d }
  }
  return mieux
}

function descendre(depart: Point2D, sol: Altitude, cibles: Cible[], tailleCelluleM: number): Cascade {
  const pas = PAS_DESCENTE_M / tailleCelluleM
  const ecart = 1 / tailleCelluleM
  const chemin = [depart]
  let p = depart
  for (let k = 0; k * PAS_DESCENTE_M < DESCENTE_MAX_M; k++) {
    for (const c of cibles) {
      if (p.x < c.minX || p.x > c.maxX || p.y < c.minY || p.y > c.maxY) continue
      const { point, distance } = plusProche(p, c.points)
      if (distance <= c.portee) return { chemin: [...chemin, point], versId: c.id }
    }
    const gx = sol({ x: p.x + ecart, y: p.y }) - sol({ x: p.x - ecart, y: p.y })
    const gy = sol({ x: p.x, y: p.y + ecart }) - sol({ x: p.x, y: p.y - ecart })
    const norme = Math.hypot(gx, gy)
    if (norme < GRADIENT_MIN) break
    p = { x: p.x - (gx / norme) * pas, y: p.y - (gy / norme) * pas }
    chemin.push(p)
  }
  return { chemin: chemin.slice(0, 1 + FLECHE_SEULE_M / PAS_DESCENTE_M), versId: null }
}

// Où va l'eau en excès de chaque baissière : au plus pentu depuis son trop-plein ;
// sans relief, à la baissière suivante de sa zone.
export function cascades(
  elements: ElementScenario[],
  descriptions: Map<number, Baissiere>,
  sol: Altitude | null,
  tailleCelluleM: number,
): Map<number, Cascade> {
  const cibles: Cible[] = []
  for (const e of elements) {
    if (!descriptions.has(e.id)) continue
    const points = contourMonde(e.geometrie)
    const portee = (Number(e.attributs?.largeur_m) || 1) / 2 / tailleCelluleM + PAS_DESCENTE_M / tailleCelluleM
    const xs = points.map((p) => p.x)
    const ys = points.map((p) => p.y)
    cibles.push({
      id: e.id,
      points,
      portee,
      minX: Math.min(...xs) - portee,
      maxX: Math.max(...xs) + portee,
      minY: Math.min(...ys) - portee,
      maxY: Math.max(...ys) + portee,
    })
  }
  const resultat = new Map<number, Cascade>()
  for (const e of elements) {
    const d = descriptions.get(e.id)
    if (!d?.tropPlein) continue
    const sortie = d.tropPlein === 'A' ? d.a : d.b
    if (sol) {
      resultat.set(e.id, descendre(sortie, sol, cibles.filter((c) => c.id !== e.id), tailleCelluleM))
      continue
    }
    const suivante = elements.find(
      (s) => s.parent_id != null && s.parent_id === e.parent_id && Number(s.attributs?.numero) === Number(e.attributs?.numero) + 1,
    )
    const cible = suivante && cibles.find((c) => c.id === suivante.id)
    if (cible) resultat.set(e.id, { chemin: [sortie, plusProche(sortie, cible.points).point], versId: cible.id })
  }
  return resultat
}

