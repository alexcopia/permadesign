// Écoulement de l'eau sur le relief (pur) : tracé d'un ruisseau depuis une
// source, et recalage d'un ruisseau dessiné sur le fond du vallon.
//
// Le relief suivi est celui du design : relief initial (MNT importé) + modelé des
// ouvrages (baissières, fossés, mares, terrassements…), qui guident donc l'eau.
// L'initial est lissé légèrement, pour suivre le terrain et non le bruit du
// relevé ; les ouvrages gardent leur profil, et le calcul se fait à leur finesse
// (une baissière de 60 cm disparaîtrait au pas du MNT).
// Calculs en repère local (mètres) ; entrées et sorties en grille (cellules).

import type { ReliefTerrain, Terrain } from '../api/client'
import { echantillonnerLigne } from '../canvas/courbe'
import { pointDansPolygone } from '../canvas/hitTest'
import type { Point2D } from '../canvas/projection'
import { altitudeLocale, deltaPatch, type PatchDeltas } from './altitude'
import { grilleVersLocal, localVersGrille, type PointLocal } from './geo'

type Repere = Pick<Terrain, 'taille_cellule_m' | 'rotation_deg'>
export type Trace = [number, number][]
type ModeLigne = 'angulaire' | 'courbe'

// Modelé d'un ouvrage. `conduitEau` : il recueille l'eau (baissière, fossé, noue,
// canal, mare) ; faux pour un terrassement, qui n'est qu'un nouveau sol.
export type Ouvrage = PatchDeltas & { conduitEau: boolean }

// Une cuvette moins profonde déborde et l'eau repart ; au-delà, elle s'y arrête.
// Un ouvrage creusé (baissière, mare…) est fait pour se remplir puis déborder : sa
// profondeur et son bourrelet s'ajoutent.
const DEBORDEMENT_NATUREL_M = 0.5
const DEBORDEMENT_OUVRAGE_M = 2
// Un bourrelet se franchit en dernier recours : son arase est nivelée à la
// réalisation, alors que son modelé suit le terrain et s'abaisse dans les creux.
// Il compte pour autant de fois sa hauteur en plus.
const REHAUSSE_BOURRELET = 5
// Δz (m) à partir duquel un point est dans un ouvrage creusé.
const CREUSEMENT_MIN_M = 0.05
// Directions essayées autour du point courant pour trouver la plus basse.
const DIRECTIONS = 32
// Largeur (m) cherchée de part et d'autre d'un tracé à recaler : un quart de sa
// longueur, bornée.
const COULOIR_MIN_M = 2
const COULOIR_MAX_M = 12
// Près d'un ouvrage, le tracé peut s'écarter davantage, pour le contourner ou le
// longer jusqu'à son débouché : la moitié de sa longueur, bornée.
const COULOIR_OUVRAGES_MAX_M = 30
// Sommets du tracé : régulièrement espacés d'au moins 1,5 m, resserrés tant qu'il
// s'écarte trop du chemin de l'eau, et assez peu nombreux pour rester modifiables.
const ECART_SOMMETS_M = 1.5
const INTERVALLES_BASE = 30
const INTERVALLES_MAX = 60
const TOLERANCE_TRACE_M = 0.25
// Finesse du calcul près des ouvrages : pas minimal, et taille maximale de grille.
const PAS_MIN_M = 0.1
const NOEUDS_MAX = 4_000_000

// --- Relief ------------------------------------------------------------------

// Lissage 3 × 3 (poids 1-2-1), bords répétés.
export function lisserRelief(relief: ReliefTerrain): ReliefTerrain {
  const { nb_colonnes: nc, nb_lignes: nl } = relief.mnt
  const passe = (src: Float32Array, pas: number, rang: (k: number) => number, nb: number) =>
    src.map((v, k) => {
      const r = rang(k)
      return (2 * v + src[r > 0 ? k - pas : k] + src[r < nb - 1 ? k + pas : k]) / 4
    })
  const enLigne = passe(relief.altitudes, 1, (k) => k % nc, nc)
  return { mnt: relief.mnt, altitudes: passe(enLigne, nc, (k) => Math.floor(k / nc), nl) }
}

// Surface du design et sa grille de calcul. Les altitudes des nœuds sont
// calculées à la demande : un écoulement n'en visite qu'une petite partie.
function surfaceDesign(reliefBrut: ReliefTerrain, ouvrages: Ouvrage[]) {
  const { mnt } = reliefBrut
  const initial = lisserRelief(reliefBrut)
  const hydrauliques = ouvrages.filter((o) => o.conduitEau)
  const cumulDeltas = (liste: Ouvrage[], p: PointLocal) =>
    liste.reduce((dz, o) => dz + deltaPatch(o, p.est, p.nord), 0)
  const altitude = (p: PointLocal) => altitudeLocale(initial, p) + cumulDeltas(ouvrages, p)

  // Grille du MNT, subdivisée jusqu'à la finesse des ouvrages.
  const finesse = Math.max(PAS_MIN_M, Math.min(mnt.pas_m, ...ouvrages.map((p) => p.pas_m)))
  const subdivisionMax = Math.floor(Math.sqrt(NOEUDS_MAX / (mnt.nb_colonnes * mnt.nb_lignes)))
  const subdivision = Math.max(1, Math.min(Math.ceil(mnt.pas_m / finesse - 1e-6), subdivisionMax))
  const pas = mnt.pas_m / subdivision
  const nc = (mnt.nb_colonnes - 1) * subdivision + 1
  const nl = (mnt.nb_lignes - 1) * subdivision + 1
  const altitudes = new Float32Array(nc * nl).fill(NaN)

  const colonne = (est: number) => Math.min(Math.max(Math.round((est - mnt.origine_est_m) / pas), 0), nc - 1)
  const ligne = (nord: number) => Math.min(Math.max(Math.round((mnt.origine_nord_m - nord) / pas), 0), nl - 1)
  const position = (k: number): PointLocal => ({
    est: mnt.origine_est_m + (k % nc) * pas,
    nord: mnt.origine_nord_m - Math.floor(k / nc) * pas,
  })
  // Δz des ouvrages qui conduisent l'eau : négatif dans leur creux, positif sur
  // leur bourrelet.
  const modele = (p: PointLocal) => cumulDeltas(hydrauliques, p)
  // Altitude vue par l'eau : bourrelets rehaussés.
  const altitudeEau = (p: PointLocal) => altitude(p) + REHAUSSE_BOURRELET * Math.max(0, modele(p))
  return {
    pas,
    nc,
    altitude,
    altitudeEau,
    zEau: (k: number) => altitudeEau(position(k)),
    modele,
    colonne,
    ligne,
    position,
    proche: (p: PointLocal) => ligne(p.nord) * nc + colonne(p.est),
    z: (k: number) => {
      if (Number.isNaN(altitudes[k])) altitudes[k] = altitude(position(k))
      return altitudes[k]
    },
    auBord: (k: number) => {
      const j = k % nc
      const i = Math.floor(k / nc)
      return i === 0 || j === 0 || i === nl - 1 || j === nc - 1
    },
    // Les huit voisins contigus, avec leur distance (m) ; `cavalier` ajoute les
    // huit suivants (pas de cavalier), pour un tracé moins calé sur la grille.
    voisins: (k: number, cavalier = false): [number, number][] => {
      const j = k % nc
      const i = Math.floor(k / nc)
      const liste: [number, number][] = []
      for (let di = -2; di <= 2; di++) {
        for (let dj = -2; dj <= 2; dj++) {
          const contigu = Math.max(Math.abs(di), Math.abs(dj)) === 1
          if (!contigu && !(cavalier && Math.abs(di * dj) === 2)) continue
          if (i + di < 0 || i + di >= nl || j + dj < 0 || j + dj >= nc) continue
          liste.push([k + di * nc + dj, Math.hypot(di, dj) * pas])
        }
      }
      return liste
    },
  }
}

function dansRelief({ mnt }: ReliefTerrain, p: PointLocal): boolean {
  return (
    p.est >= mnt.origine_est_m &&
    p.nord <= mnt.origine_nord_m &&
    p.est <= mnt.origine_est_m + (mnt.nb_colonnes - 1) * mnt.pas_m &&
    p.nord >= mnt.origine_nord_m - (mnt.nb_lignes - 1) * mnt.pas_m
  )
}

// File de priorité (tas binaire) : retire toujours la plus petite clé.
class FilePriorite {
  private tas: { cle: number; k: number }[] = []

  ajouter(cle: number, k: number) {
    const t = this.tas
    let i = t.push({ cle, k }) - 1
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (t[parent].cle <= t[i].cle) break
      ;[t[parent], t[i]] = [t[i], t[parent]]
      i = parent
    }
  }

  retirer(): { cle: number; k: number } | undefined {
    const t = this.tas
    const tete = t[0]
    const dernier = t.pop()
    if (t.length > 0 && dernier) {
      t[0] = dernier
      let i = 0
      for (;;) {
        let min = i
        for (const f of [2 * i + 1, 2 * i + 2]) if (f < t.length && t[f].cle < t[min].cle) min = f
        if (min === i) break
        ;[t[min], t[i]] = [t[i], t[min]]
        i = min
      }
    }
    return tete
  }
}

function remonter(parents: Map<number, number>, k: number): number[] {
  const chemin = [k]
  for (let p = parents.get(k); p !== undefined; p = parents.get(p)) chemin.push(p)
  return chemin.reverse()
}

type Surface = ReturnType<typeof surfaceDesign>

// L'eau monte depuis `depart`, du nœud le plus bas au plus haut, jusqu'à en
// atteindre un qui soit une sortie : chemin de l'eau vers lui, ou null s'il
// fallait dépasser l'altitude `zMax`.
function inonder(
  surface: Surface,
  depart: number,
  zMax: number,
  estSortie: (k: number, z: number) => boolean,
): number[] | null {
  const parents = new Map<number, number>()
  const vus = new Set([depart])
  const file = new FilePriorite()
  file.ajouter(surface.zEau(depart), depart)
  for (let n = file.retirer(); n && n.cle <= zMax; n = file.retirer()) {
    if (estSortie(n.k, n.cle)) return remonter(parents, n.k)
    for (const [v] of surface.voisins(n.k)) {
      if (vus.has(v)) continue
      vus.add(v)
      parents.set(v, n.k)
      file.ajouter(surface.zEau(v), v)
    }
  }
  return null
}

// --- Mise en forme du tracé -----------------------------------------------------

const ecart = (a: PointLocal, b: PointLocal) => Math.hypot(b.est - a.est, b.nord - a.nord)

function longueursCumulees(points: PointLocal[]): number[] {
  const cumul = [0]
  for (let i = 1; i < points.length; i++) cumul.push(cumul[i - 1] + ecart(points[i - 1], points[i]))
  return cumul
}

function distanceSegment(p: PointLocal, a: PointLocal, b: PointLocal): number {
  const l2 = (b.est - a.est) ** 2 + (b.nord - a.nord) ** 2
  const t = l2 === 0 ? 0 : ((p.est - a.est) * (b.est - a.est) + (p.nord - a.nord) * (b.nord - a.nord)) / l2
  const u = Math.min(Math.max(t, 0), 1)
  return ecart(p, { est: a.est + (b.est - a.est) * u, nord: a.nord + (b.nord - a.nord) * u })
}

// `n` intervalles égaux le long d'une polyligne.
function repartir(points: PointLocal[], cumul: number[], n: number): PointLocal[] {
  const total = cumul[cumul.length - 1]
  const resultat: PointLocal[] = []
  let i = 1
  for (let s = 0; s <= n; s++) {
    const d = (total * s) / n
    while (i < points.length - 1 && cumul[i] < d) i++
    const l = cumul[i] - cumul[i - 1]
    const t = l === 0 ? 0 : Math.min((d - cumul[i - 1]) / l, 1)
    const a = points[i - 1]
    const b = points[i]
    resultat.push({ est: a.est + (b.est - a.est) * t, nord: a.nord + (b.nord - a.nord) * t })
  }
  return resultat
}

// Adoucit les escaliers de la grille (extrémités fixes), puis pose des sommets
// régulièrement espacés (la courbe passant par eux ne fait pas de boucle), de
// plus en plus serrés jusqu'à ce que le tracé dessiné colle au chemin de l'eau :
// il ne doit pas couper le virage à l'entrée d'une baissière.
function mettreEnForme(points: PointLocal[], repere: Repere, mode: ModeLigne): Trace {
  let lisse = points
  for (let passe = 0; passe < 4; passe++) {
    const p = lisse
    lisse = p.map((q, i) =>
      i === 0 || i === p.length - 1
        ? q
        : {
            est: (p[i - 1].est + 2 * q.est + p[i + 1].est) / 4,
            nord: (p[i - 1].nord + 2 * q.nord + p[i + 1].nord) / 4,
          },
    )
  }
  const cumul = longueursCumulees(lisse)
  const nMax = Math.max(1, Math.round(cumul[cumul.length - 1] / ECART_SOMMETS_M))
  // Écart du chemin au tracé dessiné, cherché dans la portion correspondante.
  const fidele = (sommets: PointLocal[]) => {
    const dessin = echantillonnerLigne(
      sommets.map((p) => [p.est, p.nord]),
      mode,
    ).map(([est, nord]) => ({ est, nord }))
    return lisse.every((p, i) => {
      const centre = Math.round((cumul[i] / cumul[cumul.length - 1]) * (dessin.length - 1))
      for (let k = Math.max(1, centre - 12); k <= Math.min(dessin.length - 1, centre + 12); k++) {
        if (distanceSegment(p, dessin[k - 1], dessin[k]) <= TOLERANCE_TRACE_M) return true
      }
      return false
    })
  }
  let n = Math.min(nMax, INTERVALLES_BASE)
  let sommets = repartir(lisse, cumul, n)
  while (n < Math.min(nMax, INTERVALLES_MAX) && !fidele(sommets)) {
    n = Math.min(n + 5, nMax, INTERVALLES_MAX)
    sommets = repartir(lisse, cumul, n)
  }
  return sommets.map((p) => {
    const g = localVersGrille(p, repere)
    return [Math.round(g.x * 100) / 100, Math.round(g.y * 100) / 100]
  })
}

// --- Écoulement depuis une source --------------------------------------------------

export interface Ecoulement {
  trace: Trace
  // Où l'eau s'arrête : à la limite de la parcelle (ou du relief), ou dans une
  // cuvette trop profonde pour déborder.
  fin: 'limite' | 'cuvette'
}

// Suit la plus grande pente depuis la source. Dans un creux, l'eau monte
// jusqu'au point de débordement le plus bas et repart de là (le bout d'une
// baissière, par exemple). Tracé à dessiner en mode courbe. Null si la source
// est hors du relief, ou si l'eau ne peut pas en partir.
export function tracerEcoulement(
  source: Point2D,
  relief: ReliefTerrain,
  ouvrages: Ouvrage[],
  repere: Repere,
  parcelle: Trace,
): Ecoulement | null {
  const depart = grilleVersLocal(source, repere)
  if (!dansRelief(relief, depart)) return null
  const surface = surfaceDesign(relief, ouvrages)
  const { pas } = surface
  const z = surface.altitudeEau
  const dansParcelle = (p: PointLocal) => pointDansPolygone(localVersGrille(p, repere), parcelle)

  // Une source hors parcelle s'écoule jusqu'au bord du relief, ou traverse la
  // parcelle et s'arrête à sa sortie.
  let entree = dansParcelle(depart)
  const sorti = (p: PointLocal) => {
    if (!dansRelief(relief, p)) return true
    const dedans = dansParcelle(p)
    if (dedans) entree = true
    return entree && !dedans
  }
  let points = [depart]
  let courant = depart
  const conclure = (fin: Ecoulement['fin']): Ecoulement | null =>
    points.length > 1 && ecart(points[0], courant) >= relief.mnt.pas_m ? { trace: mettreEnForme(points, repere, 'courbe'), fin } : null

  for (;;) {
    // Descente : le point le plus bas du cercle d'un pas de rayon (à distance
    // égale, donc sans favoriser les diagonales de la grille).
    const autour = (d: number): PointLocal => {
      const angle = (2 * Math.PI * d) / DIRECTIONS
      return { est: courant.est + pas * Math.cos(angle), nord: courant.nord + pas * Math.sin(angle) }
    }
    const altitudes = Array.from({ length: DIRECTIONS }, (_, d) => z(autour(d)))
    const d = altitudes.indexOf(Math.min(...altitudes))
    // Direction affinée entre les voisines (parabole par les trois points).
    const avant = altitudes[(d + DIRECTIONS - 1) % DIRECTIONS]
    const apres = altitudes[(d + 1) % DIRECTIONS]
    const courbure = avant - 2 * altitudes[d] + apres
    const affine = autour(courbure > 0 ? d + (avant - apres) / (2 * courbure) : d)
    const plusBas = z(affine) < Math.min(altitudes[d], z(courant) - 1e-4) ? affine : altitudes[d] < z(courant) - 1e-4 ? autour(d) : null
    if (plusBas) {
      courant = plusBas
      points.push(courant)
      if (sorti(courant)) return conclure('limite')
      continue
    }

    // Creux : l'eau monte depuis le fond jusqu'à pouvoir descendre plus bas.
    const fond = surface.proche(courant)
    const zFond = Math.min(surface.zEau(fond), z(courant))
    const debordement =
      surface.modele(courant) < -CREUSEMENT_MIN_M ? DEBORDEMENT_OUVRAGE_M : DEBORDEMENT_NATUREL_M
    let limite = false
    const sortie = inonder(surface, fond, zFond + debordement, (k, zk) => {
      limite = surface.auBord(k) || (k !== fond && sorti(surface.position(k)))
      return limite || zk < zFond - 1e-4
    })
    if (sortie === null) return conclure('cuvette')

    // Le débordement peut remonter le long du tracé : on repart du dernier point
    // où il s'en écarte, sans aller-retour.
    const chemin = sortie.map(surface.position)
    let reprise = 0
    let coupe = points.length
    chemin.forEach((p, i) => {
      const proche = points.findIndex((q) => ecart(p, q) <= pas)
      if (proche >= 0) {
        reprise = i + 1
        coupe = proche + 1
      }
    })
    courant = chemin[chemin.length - 1]
    points = [...points.slice(0, coupe), ...chemin.slice(reprise)]
    if (limite) return conclure('limite')
  }
}

// --- Recalage d'un tracé existant ----------------------------------------------------

// Poids du chemin cherché, par mètre parcouru : longueur, hauteur au-dessus du
// point le plus bas de la coupe (1 = haut de la coupe), éloignement du tracé
// d'origine (1 = bord du couloir). Remonter coûte en plus, par mètre de dénivelé.
const COUT_LONGUEUR = 0.1
const COUT_HAUTEUR = 1
const COUT_ELOIGNEMENT = 0.4
const COUT_REMONTEE = 5
// Dénivelé minimal (m) d'une coupe : en deçà, le sol est plat, pas un vallon.
const DENIVELE_MIN_M = 0.2

// Nœuds à moins de `rayon` de la ligne, sans dépasser ses extrémités : distance,
// et abscisse le long de la ligne (m depuis le début).
function noeudsProches(surface: Surface, ligne: PointLocal[], cumul: number[], rayon: number) {
  const { pas, nc } = surface
  const longueur = cumul[cumul.length - 1]
  const proches = new Map<number, { distance: number; abscisse: number }>()
  for (let s = 1; s < ligne.length; s++) {
    const a = ligne[s - 1]
    const b = ligne[s]
    const l = cumul[s] - cumul[s - 1]
    if (l === 0) continue
    const [ue, un] = [(b.est - a.est) / l, (b.nord - a.nord) / l]
    const i1 = surface.ligne(Math.min(a.nord, b.nord) - rayon)
    const j1 = surface.colonne(Math.max(a.est, b.est) + rayon)
    for (let i = surface.ligne(Math.max(a.nord, b.nord) + rayon); i <= i1; i++) {
      for (let j = surface.colonne(Math.min(a.est, b.est) - rayon); j <= j1; j++) {
        const k = i * nc + j
        const p = surface.position(k)
        const t = (p.est - a.est) * ue + (p.nord - a.nord) * un
        const u = Math.min(Math.max(t, 0), l)
        const distance = Math.hypot(p.est - a.est - ue * u, p.nord - a.nord - un * u)
        if (distance > rayon || distance >= (proches.get(k)?.distance ?? Infinity)) continue
        // Au-delà d'une extrémité, l'abscisse continue (négative, ou > longueur).
        const horsBout = (s === 1 && t < 0) || (s === ligne.length - 1 && t > l)
        proches.set(k, { distance, abscisse: cumul[s - 1] + (horsBout ? t : u) })
      }
    }
  }
  for (const [k, { abscisse }] of proches) {
    if (abscisse < -pas || abscisse > longueur + pas) proches.delete(k)
  }
  return proches
}

// Un ouvrage modèle-t-il le terrain à moins de `rayon` de la ligne ?
function ouvrageProche(ouvrages: Ouvrage[], ligne: PointLocal[], rayon: number): boolean {
  return ouvrages.some((p) => {
    const estMax = p.origine_est_m + (p.nb_colonnes - 1) * p.pas_m
    const nordMin = p.origine_nord_m - (p.nb_lignes - 1) * p.pas_m
    return ligne.some((b, i) => {
      const a = ligne[Math.max(0, i - 1)]
      return (
        Math.max(a.est, b.est) + rayon >= p.origine_est_m &&
        Math.min(a.est, b.est) - rayon <= estMax &&
        Math.max(a.nord, b.nord) + rayon >= nordMin &&
        Math.min(a.nord, b.nord) - rayon <= p.origine_nord_m
      )
    })
  })
}

// Recale un tracé (points affichés) là où le relief est localement le plus bas :
// chemin de moindre coût dans un couloir autour de lui, chaque point étant
// comparé au plus bas de sa coupe en travers. L'extrémité amont (la plus haute)
// ne bouge pas ; l'extrémité aval peut glisser en travers. Le sens du tracé est
// conservé. `mode` : celui de la ligne à dessiner. Null si le tracé sort du relief.
export function adapterAuRelief(
  points: Trace,
  relief: ReliefTerrain,
  ouvrages: Ouvrage[],
  repere: Repere,
  mode: ModeLigne,
): Trace | null {
  const ligne = points.map(([x, y]) => grilleVersLocal({ x, y }, repere))
  if (ligne.length < 2 || !ligne.every((p) => dansRelief(relief, p))) return null
  const surface = surfaceDesign(relief, ouvrages)
  const { pas } = surface
  const versAval = surface.altitude(ligne[0]) >= surface.altitude(ligne[ligne.length - 1])
  if (!versAval) ligne.reverse()

  const cumul = longueursCumulees(ligne)
  const longueur = cumul[cumul.length - 1]
  if (longueur < 2 * relief.mnt.pas_m) return null
  const couloir = Math.min(Math.max(longueur / 4, COULOIR_MIN_M), COULOIR_MAX_M)
  const rayon = ouvrageProche(ouvrages, ligne, couloir)
    ? Math.max(couloir, Math.min(longueur / 2, COULOIR_OUVRAGES_MAX_M))
    : couloir
  const candidats = noeudsProches(surface, ligne, cumul, rayon)

  // Altitudes extrêmes de chaque coupe du couloir (tranches d'un mètre au moins).
  const tranche = Math.max(2 * pas, 1)
  const coupes = Array.from({ length: Math.floor(longueur / tranche) + 1 }, () => ({ min: Infinity, max: -Infinity }))
  const coupeDe = (abscisse: number) =>
    coupes[Math.min(Math.max(Math.floor(abscisse / tranche), 0), coupes.length - 1)]
  for (const [k, { distance, abscisse }] of candidats) {
    if (distance > couloir) continue
    const coupe = coupeDe(abscisse)
    coupe.min = Math.min(coupe.min, surface.z(k))
    coupe.max = Math.max(coupe.max, surface.z(k))
  }
  // Coût au mètre d'un nœud du couloir, et sol hors ouvrages hydrauliques : ceux-ci
  // se traitent à part, l'eau n'y suit pas le chemin le plus commode.
  const calcules = new Map<number, { cout: number; sol: number }>()
  const noeud = (k: number) => {
    const connu = calcules.get(k)
    if (connu) return connu
    const { distance, abscisse } = candidats.get(k)!
    const { min, max } = coupeDe(abscisse)
    const hauteur = Math.max(0, surface.z(k) - min) / Math.max(max - min, DENIVELE_MIN_M)
    const valeurs = {
      cout: COUT_LONGUEUR + COUT_HAUTEUR * hauteur + COUT_ELOIGNEMENT * (distance / couloir) ** 2,
      sol: surface.z(k) - surface.modele(surface.position(k)),
    }
    calcules.set(k, valeurs)
    return valeurs
  }
  const deltaDe = (o: Ouvrage, k: number) => {
    const p = surface.position(k)
    return deltaPatch(o, p.est, p.nord)
  }

  // Plus court chemin (Dijkstra) d'un nœud à la coupe aval, hors des ouvrages déjà
  // traversés.
  const versLAval = (depart: number, traverses: Ouvrage[]): number[] | null => {
    const interdit = (k: number) =>
      traverses.some((o) => Math.abs(deltaDe(o, k)) > CREUSEMENT_MIN_M)
    const couts = new Map([[depart, 0]])
    const parents = new Map<number, number>()
    const finis = new Set<number>()
    const file = new FilePriorite()
    file.ajouter(0, depart)
    for (let n = file.retirer(); n; n = file.retirer()) {
      if (finis.has(n.k)) continue
      finis.add(n.k)
      if (candidats.get(n.k)!.abscisse >= longueur - pas / 2) return remonter(parents, n.k)
      const ici = noeud(n.k)
      for (const [v, d] of surface.voisins(n.k, true)) {
        if (!candidats.has(v) || finis.has(v) || interdit(v)) continue
        const la = noeud(v)
        const cout = n.cle + (d * (ici.cout + la.cout)) / 2 + COUT_REMONTEE * Math.max(0, la.sol - ici.sol)
        if (cout < (couts.get(v) ?? Infinity)) {
          couts.set(v, cout)
          parents.set(v, n.k)
          file.ajouter(cout, v)
        }
      }
    }
    return null
  }

  // Chemin de l'eau dans un ouvrage, de son entrée au premier nœud dehors : elle le
  // remplit et sort au débordement le plus bas (le bout d'une baissière).
  const traverser = (o: Ouvrage, entree: number): number[] | null => {
    let fond = Infinity
    const chemin = inonder(surface, entree, surface.zEau(entree) + DEBORDEMENT_OUVRAGE_M, (k, zk) => {
      const dehors = Math.abs(deltaDe(o, k)) <= CREUSEMENT_MIN_M
      if (!dehors) fond = Math.min(fond, zk)
      return dehors && zk < fond
    })
    if (!chemin) return null
    let dernier = chemin.length - 1
    while (dernier > 0 && Math.abs(deltaDe(o, chemin[dernier - 1])) <= CREUSEMENT_MIN_M) dernier--
    return chemin.slice(0, dernier + 1)
  }

  const amont = surface.proche(ligne[0])
  if (!candidats.has(amont)) return null
  let noeuds = versLAval(amont, [])
  if (!noeuds) return null
  // Chaque ouvrage rencontré dévie le tracé, qui rejoint ensuite l'aval. Il est
  // gardé tel quel s'il s'y termine (une mare alimentée), ou si l'eau en ressort
  // hors du couloir (une longue baissière est alors franchie par débordement).
  const traverses: Ouvrage[] = []
  const restants = ouvrages.filter((o) => o.conduitEau)
  let depuis = 0
  for (;;) {
    let entree = -1
    let rencontre: Ouvrage | undefined
    for (let i = depuis; i < noeuds.length && !rencontre; i++) {
      rencontre = restants.find((o) => deltaDe(o, noeuds![i]) < -CREUSEMENT_MIN_M)
      entree = i
    }
    if (!rencontre) break
    const ouvrage = rencontre
    restants.splice(restants.indexOf(ouvrage), 1)
    if (Math.abs(deltaDe(ouvrage, noeuds[noeuds.length - 1])) > CREUSEMENT_MIN_M) continue
    const dedans = traverser(ouvrage, noeuds[entree])
    const sortie = dedans?.[dedans.length - 1]
    if (!dedans || sortie === undefined || !candidats.has(sortie)) continue
    const suite = versLAval(sortie, [...traverses, ouvrage])
    if (!suite) continue
    traverses.push(ouvrage)
    noeuds = [...noeuds.slice(0, entree), ...dedans, ...suite.slice(1)]
    depuis = entree + dedans.length
  }

  const chemin = noeuds.map(surface.position)
  chemin[0] = ligne[0]
  const aval = ligne[ligne.length - 1]
  if (ecart(chemin[chemin.length - 1], aval) <= relief.mnt.pas_m) chemin[chemin.length - 1] = aval
  const trace = mettreEnForme(chemin, repere, mode)
  return versAval ? trace : trace.reverse()
}
