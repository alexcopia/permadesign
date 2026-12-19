// Relief du terrain pour la scène 3D : repère de scène, échantillonnage du MNT
// et maillage. Fonctions pures (testables sous Node, sans WebGL).
//
// Repère de scène (mètres) : X = est, Z = sud (−nord), Y = altitude relative à
// l'altitude de référence, multipliée par l'exagération verticale. Une caméra
// regardant vers −Y avec « haut » = −Z montre donc le nord en haut.
// Les géométries des éléments restent en coordonnées de grille (cellules) :
// grille → local (est/nord, rotation comprise, utils/geo.ts) → scène.

import { BufferAttribute, BufferGeometry } from 'three'

import type { PatchModele, ReliefTerrain, Terrain } from '../api/client'
import type { Point2D } from '../canvas/projection'
import { grilleVersLocal, localVersGrille, type PointLocal } from '../utils/geo'

export type RepereTerrain = Pick<Terrain, 'taille_cellule_m' | 'rotation_deg'>

// Paramètres de passage local → scène.
export interface RepereScene {
  repere: RepereTerrain
  altitudeReference: number // altitude (m) placée à Y = 0
  exageration: number // facteur vertical (1 = réel)
  // Déplacement d'ensemble (m) appliqué aux points de grille, en cours
  // d'ajustement des limites du terrain ; absent = aucun.
  translation?: PointLocal
}

// Point de grille → repère local de la scène (translation comprise).
export function grilleVersLocalScene(p: Point2D, rs: RepereScene): PointLocal {
  const l = grilleVersLocal(p, rs.repere)
  return rs.translation ? { est: l.est + rs.translation.est, nord: l.nord + rs.translation.nord } : l
}

export interface PointScene {
  x: number
  y: number
  z: number
}

// --- Échantillonnage du MNT ------------------------------------------------

// Altitude (m) au point local, interpolation bilinéaire bornée à l'emprise du
// MNT (miroir de backend/app/services/mnt.py::altitude_locale).
export function altitudeLocale(relief: ReliefTerrain, p: PointLocal): number {
  const { mnt, altitudes } = relief
  const nl = mnt.nb_lignes
  const nc = mnt.nb_colonnes
  const fi = Math.min(Math.max((mnt.origine_nord_m - p.nord) / mnt.pas_m, 0), nl - 1)
  const fj = Math.min(Math.max((p.est - mnt.origine_est_m) / mnt.pas_m, 0), nc - 1)
  const i0 = Math.min(Math.floor(fi), Math.max(nl - 2, 0))
  const j0 = Math.min(Math.floor(fj), Math.max(nc - 2, 0))
  const i1 = Math.min(i0 + 1, nl - 1)
  const j1 = Math.min(j0 + 1, nc - 1)
  const ti = fi - i0
  const tj = fj - j0
  const a = altitudes[i0 * nc + j0]
  const b = altitudes[i0 * nc + j1]
  const c = altitudes[i1 * nc + j0]
  const d = altitudes[i1 * nc + j1]
  return (a * (1 - tj) + b * tj) * (1 - ti) + (c * (1 - tj) + d * tj) * ti
}

// Altitude (m) au point de grille, ou null sans relief.
export function altitudeGrille(
  relief: ReliefTerrain | null | undefined,
  repere: RepereTerrain,
  p: Point2D,
): number | null {
  return relief ? altitudeLocale(relief, grilleVersLocal(p, repere)) : null
}

// --- Passages grille / local / scène ---------------------------------------

export function localVersScene(p: PointLocal, altitude: number, rs: RepereScene): PointScene {
  return { x: p.est, y: (altitude - rs.altitudeReference) * rs.exageration, z: -p.nord }
}

// Point de grille posé au sol (altitude du MNT, ou référence sans relief),
// surélevé de `decalage` mètres (évite le z-fighting des couches drapées).
export function grilleVersScene(
  p: Point2D,
  relief: ReliefTerrain | null | undefined,
  rs: RepereScene,
  decalage = 0,
): PointScene {
  const local = grilleVersLocalScene(p, rs)
  const alt = relief ? altitudeLocale(relief, local) : rs.altitudeReference
  const s = localVersScene(local, alt, rs)
  return { ...s, y: s.y + decalage }
}

// Point de scène (X, Z) → coordonnées de grille (l'altitude est ignorée).
export function sceneVersGrille(x: number, z: number, rs: Pick<RepereScene, 'repere' | 'translation'>): Point2D {
  const t = rs.translation ?? { est: 0, nord: 0 }
  return localVersGrille({ est: x - t.est, nord: -z - t.nord }, rs.repere)
}

// --- Relief projeté (modelé des ouvrages) ----------------------------------

export type PatchDeltas = Pick<
  PatchModele,
  'pas_m' | 'origine_est_m' | 'origine_nord_m' | 'nb_colonnes' | 'nb_lignes' | 'deltas'
>

// Δz du patch au point local (bilinéaire, 0 hors du patch).
export function deltaPatch(p: PatchDeltas, est: number, nord: number): number {
  const fi = (p.origine_nord_m - nord) / p.pas_m
  const fj = (est - p.origine_est_m) / p.pas_m
  if (fi < 0 || fj < 0 || fi > p.nb_lignes - 1 || fj > p.nb_colonnes - 1) return 0
  const i0 = Math.min(Math.floor(fi), Math.max(p.nb_lignes - 2, 0))
  const j0 = Math.min(Math.floor(fj), Math.max(p.nb_colonnes - 2, 0))
  const i1 = Math.min(i0 + 1, p.nb_lignes - 1)
  const j1 = Math.min(j0 + 1, p.nb_colonnes - 1)
  const ti = fi - i0
  const tj = fj - j0
  const d = p.deltas
  const n = p.nb_colonnes
  return (
    (d[i0 * n + j0] * (1 - tj) + d[i0 * n + j1] * tj) * (1 - ti) +
    (d[i1 * n + j0] * (1 - tj) + d[i1 * n + j1] * tj) * ti
  )
}

// Relief projeté du scénario : relief initial (préexistant, inchangé) + Σ Δz
// des ouvrages, aux nœuds du MNT. `deltas` : Σ Δz par nœud (teinte déblai /
// remblai). Seuls les nœuds couverts par un patch sont parcourus.
export function reliefProjete(
  relief: ReliefTerrain,
  patchs: PatchDeltas[],
): { relief: ReliefTerrain; deltas: Float32Array } {
  const { mnt } = relief
  const deltas = new Float32Array(relief.altitudes.length)
  for (const p of patchs) {
    const estMax = p.origine_est_m + (p.nb_colonnes - 1) * p.pas_m
    const nordMin = p.origine_nord_m - (p.nb_lignes - 1) * p.pas_m
    const j0 = Math.max(0, Math.ceil((p.origine_est_m - mnt.origine_est_m) / mnt.pas_m))
    const j1 = Math.min(mnt.nb_colonnes - 1, Math.floor((estMax - mnt.origine_est_m) / mnt.pas_m))
    const i0 = Math.max(0, Math.ceil((mnt.origine_nord_m - p.origine_nord_m) / mnt.pas_m))
    const i1 = Math.min(mnt.nb_lignes - 1, Math.floor((mnt.origine_nord_m - nordMin) / mnt.pas_m))
    for (let i = i0; i <= i1; i++) {
      const nord = mnt.origine_nord_m - i * mnt.pas_m
      for (let j = j0; j <= j1; j++) {
        deltas[i * mnt.nb_colonnes + j] += deltaPatch(p, mnt.origine_est_m + j * mnt.pas_m, nord)
      }
    }
  }
  const altitudes = relief.altitudes.map((a, k) => a + deltas[k])
  let altMin = Infinity
  let altMax = -Infinity
  for (const a of altitudes) {
    if (a < altMin) altMin = a
    if (a > altMax) altMax = a
  }
  return { relief: { mnt: { ...mnt, alt_min: altMin, alt_max: altMax }, altitudes }, deltas }
}

// --- Maillage --------------------------------------------------------------

// Côté maximal du maillage affiché (en nœuds) : au-delà, le MNT est décimé.
export const COTE_MAX_MAILLAGE = 512

// Maillage du MNT dans le repère de scène (triangles, normales calculées).
// `masque(p)` (optionnel) : valeur 0..1 par nœud de grille, stockée dans
// l'attribut `masque` (ex. 1 dans la parcelle, 0 dehors). `deltas`
// (optionnel, par nœud du MNT) : Δz du modelé, attribut `delta` (teinte).
export function maillageRelief(
  relief: ReliefTerrain,
  rs: RepereScene,
  masque?: (grille: Point2D) => number,
  coteMax = COTE_MAX_MAILLAGE,
  deltas?: Float32Array,
): BufferGeometry {
  const { mnt, altitudes } = relief
  const pasIdx = Math.max(1, Math.ceil(Math.max(mnt.nb_lignes, mnt.nb_colonnes) / coteMax))
  const lignes: number[] = []
  const colonnes: number[] = []
  for (let i = 0; i < mnt.nb_lignes; i += pasIdx) lignes.push(i)
  if (lignes[lignes.length - 1] !== mnt.nb_lignes - 1) lignes.push(mnt.nb_lignes - 1)
  for (let j = 0; j < mnt.nb_colonnes; j += pasIdx) colonnes.push(j)
  if (colonnes[colonnes.length - 1] !== mnt.nb_colonnes - 1) colonnes.push(mnt.nb_colonnes - 1)

  const nl = lignes.length
  const nc = colonnes.length
  const positions = new Float32Array(nl * nc * 3)
  const valeursMasque = new Float32Array(nl * nc)
  const valeursDelta = new Float32Array(nl * nc)
  let k = 0
  for (const i of lignes) {
    for (const j of colonnes) {
      const local = { est: mnt.origine_est_m + j * mnt.pas_m, nord: mnt.origine_nord_m - i * mnt.pas_m }
      const s = localVersScene(local, altitudes[i * mnt.nb_colonnes + j], rs)
      positions.set([s.x, s.y, s.z], k * 3)
      valeursMasque[k] = masque ? masque(localVersGrille(local, rs.repere)) : 1
      if (deltas) valeursDelta[k] = deltas[i * mnt.nb_colonnes + j]
      k++
    }
  }
  return assemblerGrille(positions, valeursMasque, nl, nc, valeursDelta)
}

// Sol plat (sans relief importé) couvrant un rectangle local.
export function maillagePlat(
  emprise: { estMin: number; estMax: number; nordMin: number; nordMax: number },
  rs: RepereScene,
  masque?: (grille: Point2D) => number,
  pasSouhaite = 1,
  coteMax = COTE_MAX_MAILLAGE,
): BufferGeometry {
  // Pas élargi sur les grandes emprises : au plus coteMax nœuds par côté.
  const pas = Math.max(
    pasSouhaite,
    (emprise.estMax - emprise.estMin) / (coteMax - 1),
    (emprise.nordMax - emprise.nordMin) / (coteMax - 1),
  )
  const nc = Math.max(2, Math.ceil((emprise.estMax - emprise.estMin) / pas) + 1)
  const nl = Math.max(2, Math.ceil((emprise.nordMax - emprise.nordMin) / pas) + 1)
  const positions = new Float32Array(nl * nc * 3)
  const valeursMasque = new Float32Array(nl * nc)
  let k = 0
  for (let i = 0; i < nl; i++) {
    for (let j = 0; j < nc; j++) {
      const local = {
        est: emprise.estMin + ((emprise.estMax - emprise.estMin) * j) / (nc - 1),
        nord: emprise.nordMax - ((emprise.nordMax - emprise.nordMin) * i) / (nl - 1),
      }
      const s = localVersScene(local, rs.altitudeReference, rs)
      positions.set([s.x, s.y, s.z], k * 3)
      valeursMasque[k] = masque ? masque(localVersGrille(local, rs.repere)) : 1
      k++
    }
  }
  return assemblerGrille(positions, valeursMasque, nl, nc)
}

function assemblerGrille(
  positions: Float32Array,
  masque: Float32Array,
  nl: number,
  nc: number,
  delta = new Float32Array(nl * nc),
): BufferGeometry {
  // Deux triangles par maille, orientés vers +Y (vus du dessus).
  const indices = new Uint32Array((nl - 1) * (nc - 1) * 6)
  let t = 0
  for (let i = 0; i < nl - 1; i++) {
    for (let j = 0; j < nc - 1; j++) {
      const a = i * nc + j
      const b = a + 1
      const c = a + nc
      const d = c + 1
      indices.set([a, c, b, b, c, d], t)
      t += 6
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(positions, 3))
  geo.setAttribute('masque', new BufferAttribute(masque, 1))
  geo.setAttribute('delta', new BufferAttribute(delta, 1))
  geo.setIndex(new BufferAttribute(indices, 1))
  geo.computeVertexNormals()
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return geo
}

// --- Drapage de polylignes -------------------------------------------------

// Polyligne de grille posée sur le relief : chaque segment est densifié au pas
// `pasM` (mètres) pour épouser le terrain, puis surélevé de `decalage`.
export function draperPolyligne(
  points: Point2D[],
  relief: ReliefTerrain | null | undefined,
  rs: RepereScene,
  ferme: boolean,
  pasM = 0.5,
  decalage = 0.04,
): PointScene[] {
  if (points.length === 0) return []
  const sommets = ferme && points.length > 2 ? [...points, points[0]] : points
  const taille = rs.repere.taille_cellule_m
  const resultat: PointScene[] = [grilleVersScene(sommets[0], relief, rs, decalage)]
  for (let k = 1; k < sommets.length; k++) {
    const a = sommets[k - 1]
    const b = sommets[k]
    const longueurM = Math.hypot(b.x - a.x, b.y - a.y) * taille
    const n = relief ? Math.max(1, Math.ceil(longueurM / pasM)) : 1
    for (let t = 1; t <= n; t++) {
      const p = { x: a.x + ((b.x - a.x) * t) / n, y: a.y + ((b.y - a.y) * t) / n }
      resultat.push(grilleVersScene(p, relief, rs, decalage))
    }
  }
  return resultat
}
