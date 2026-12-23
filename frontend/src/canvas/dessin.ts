import { type Graphics, Matrix } from 'pixi.js'

import type { ElementScenario, Geometrie } from '../api/client'
import type { EtatCommentairesElement } from '../utils/commentaires'
import { COULEUR_CONTOUR_SOL, couleurSol } from '../utils/sols'
import { anneaux, contourEllipse, contourMonde, pointReference, pointsAffichage } from './geometrieUtils'
import { texturePixi } from './textures/registreTextures'
import { texture as definitionTexture } from './textures/textures'
import {
  assombrir,
  COULEUR_ALERTE,
  COULEUR_ALERTE_TRAIT,
  COULEUR_BADGE,
  COULEUR_BAISSIERE,
  COULEUR_COMMENTAIRE_LU,
  COULEUR_COMMENTAIRE_NON_LU,
  COULEUR_COMMENTAIRE_TRAIT,
  COULEUR_COMMENTAIRE_TRAITE,
  COULEUR_RESSOURCES,
  COULEUR_SELECTION,
  COULEUR_ZONE_FONCTIONNELLE,
  couleurZonePermacole,
  type IconeRendu,
} from './iconRegistry'
import { type Camera, DEMI_LARGEUR_TUILE, mondeVersEcran, type Point2D } from './projection'
import { demiLargeurCellules, rubanMonde } from './ruban'
import {
  epaisseurPente,
  flechesZonePentue,
  lireNombre,
  lireTexte,
  PENTE_DEFAUT,
  TYPE_PENTE_DEFAUT,
} from './topo'

export function projeterEllipse(
  centre: Point2D,
  rayonX: number,
  rayonY: number,
  rotation: number,
  camera: Camera,
  segments = 40,
): Point2D[] {
  return contourEllipse(centre, rayonX, rayonY, rotation, segments).map((p) => mondeVersEcran(p, camera))
}

export function projeterCercle(centre: Point2D, rayon: number, camera: Camera, segments = 40) {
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

export function contourEcran(geometrie: Geometrie, camera: Camera): Point2D[] {
  return contourMonde(geometrie).map((p) => mondeVersEcran(p, camera))
}

export interface OptionsDessin {
  selectionnee: boolean
  // Style de trait pointillé = géométrie d'esquisse en vue terrain (spec 13.4).
  traitEsquisse: boolean
  reduitEnPoint: boolean
  // Taille d'une cellule (m) : lignes à largeur réelle (attribut largeur_m).
  tailleCelluleM?: number
}

// Sous cette épaisseur à l'écran, le ruban cède la place au trait standard
// (une ligne reste lisible quand on dézoome).
const RUBAN_MIN_PX = 3

// Ligne à largeur réelle (chemin, fossé, noue…) : ruban de l'épaisseur de
// l'ouvrage, projeté depuis le monde. False si trop fin à l'écran.
function dessinerRuban(
  g: Graphics,
  geometrie: Geometrie,
  demiLargeur: number,
  icone: IconeRendu,
  camera: Camera,
  options: OptionsDessin,
): boolean {
  const origine = mondeVersEcran({ x: 0, y: 0 }, camera)
  const unite = mondeVersEcran({ x: 1, y: 0 }, camera)
  const pxParCellule = Math.hypot(unite.x - origine.x, unite.y - origine.y)
  if (2 * demiLargeur * pxParCellule < RUBAN_MIN_PX) return false
  const ruban = rubanMonde(
    contourMonde(geometrie).map((p) => [p.x, p.y] as [number, number]),
    demiLargeur,
  )
  if (ruban.length < 4) return false
  const points = ruban.map((p) => mondeVersEcran(p, camera))
  const esquisse = icone.pointille || options.traitEsquisse
  tracerPolyligne(g, points, true)
  g.fill({ color: icone.couleur, alpha: esquisse ? 0.3 : 0.6 })
  if (esquisse) tracerPolylignePointillee(g, [...points, points[0]])
  else tracerPolyligne(g, points, true)
  g.stroke({
    width: options.selectionnee ? 2.5 : 1,
    color: options.selectionnee ? COULEUR_SELECTION : icone.couleurContour,
  })
  return true
}

export function dessinerGeometrie(
  g: Graphics,
  geometrie: Geometrie,
  icone: IconeRendu,
  camera: Camera,
  options: OptionsDessin,
) {
  const { selectionnee, traitEsquisse, reduitEnPoint } = options
  const contour = selectionnee ? 3 : 1.5
  const couleurContour = selectionnee ? COULEUR_SELECTION : icone.couleurContour

  if (reduitEnPoint) {
    // Paliers éloignés : l'élément est réduit à sa coordonnée centrale (spec 12.7).
    const p = mondeVersEcran(pointReference(geometrie), camera)
    g.circle(p.x, p.y, 4)
    g.fill(icone.couleur)
    if (selectionnee) g.stroke({ width: 2, color: COULEUR_SELECTION })
    return
  }

  if (geometrie.type === 'point') {
    const p = mondeVersEcran({ x: geometrie.x, y: geometrie.y }, camera)
    const r = 9 * Math.sqrt(camera.zoom)
    g.circle(p.x, p.y, r)
    g.fill(icone.couleur)
    g.stroke({ width: contour, color: couleurContour })
    return
  }

  const points = contourEcran(geometrie, camera)
  if (geometrie.type === 'ligne') {
    if (icone.pointille || traitEsquisse) {
      tracerPolylignePointillee(g, points, ...(icone.tirets ?? []))
    } else {
      tracerPolyligne(g, points)
    }
    g.stroke({
      width: Math.max(contour, icone.epaisseur ?? 3),
      color: selectionnee ? COULEUR_SELECTION : icone.couleur,
      alpha: selectionnee ? 1 : (icone.opacite ?? 1),
      join: 'round',
    })
    return
  }

  if (traitEsquisse) {
    tracerPolyligne(g, points, true)
    g.fill({ color: icone.couleur, alpha: 0.25 })
    tracerPolylignePointillee(g, [...points, points[0]])
    g.stroke({ width: contour, color: couleurContour })
  } else {
    tracerPolyligne(g, points, true)
    g.fill({ color: icone.couleur, alpha: 0.55 })
    g.stroke({ width: contour, color: couleurContour })
  }
}

// Hachures obliques clippées au polygone (trame de la zone 6). N'émet que des
// segments moveTo/lineTo ; l'appelant applique g.stroke sur ce nouveau chemin.
// `vue` (px) : partie visible, au-delà de laquelle rien n'est tracé.
export function tracerHachures(
  g: Graphics,
  anneauxEcran: Point2D[][],
  ecart = 9,
  angleDeg = 45,
  vue?: { largeur: number; hauteur: number },
) {
  const a = (angleDeg * Math.PI) / 180
  const dir = { x: Math.cos(a), y: Math.sin(a) } // direction des hachures
  const nor = { x: -Math.sin(a), y: Math.cos(a) } // axe de balayage (⊥)
  let min = Infinity
  let max = -Infinity
  for (const p of anneauxEcran.flat()) {
    const c = p.x * nor.x + p.y * nor.y
    if (c < min) min = c
    if (c > max) max = c
  }
  if (vue) {
    const coins = [0, vue.largeur].flatMap((x) => [0, vue.hauteur].map((y) => x * nor.x + y * nor.y))
    min = Math.max(min, Math.min(...coins))
    max = Math.min(max, Math.max(...coins))
  }
  for (let c = Math.ceil(min / ecart) * ecart; c < max; c += ecart) {
    const inters: number[] = []
    for (const points of anneauxEcran) {
      for (let i = 0; i < points.length; i++) {
        const p0 = points[i]
        const p1 = points[(i + 1) % points.length]
        const f0 = p0.x * nor.x + p0.y * nor.y - c
        const f1 = p1.x * nor.x + p1.y * nor.y - c
        if (f0 === f1) continue
        const t = f0 / (f0 - f1)
        if (t < 0 || t >= 1) continue // demi-ouvert : chaque sommet compté une fois
        const px = p0.x + t * (p1.x - p0.x)
        const py = p0.y + t * (p1.y - p0.y)
        inters.push(px * dir.x + py * dir.y)
      }
    }
    inters.sort((u, v) => u - v)
    for (let k = 0; k + 1 < inters.length; k += 2) {
      // Point = c·nor + s·dir (base orthonormée {dir, nor}).
      g.moveTo(c * nor.x + inters[k] * dir.x, c * nor.y + inters[k] * dir.y)
      g.lineTo(c * nor.x + inters[k + 1] * dir.x, c * nor.y + inters[k + 1] * dir.y)
    }
  }
}

export function dessinerZone(
  g: Graphics,
  geometrie: Geometrie,
  estFonctionnelle: boolean,
  numero: number | null,
  camera: Camera,
  selectionnee: boolean,
) {
  if (geometrie.type !== 'polygone') return
  const [points, ...trous] = anneaux(geometrie).map((a) => a.map(([x, y]) => mondeVersEcran({ x, y }, camera)))
  const remplir = (couleur: number, alpha: number) => {
    tracerPolyligne(g, points, true)
    g.fill({ color: couleur, alpha })
    if (trous.length === 0) return
    // Tous d'un coup : `cut` ne découpe que le dernier remplissage.
    for (const trou of trous) tracerPolyligne(g, trou, true)
    g.cut()
  }
  if (estFonctionnelle) {
    // Famille de teinte distincte + trait tireté pour ne jamais se confondre.
    remplir(COULEUR_ZONE_FONCTIONNELLE, 0.3)
    tracerPolylignePointillee(g, [...points, points[0]], 10, 6)
    g.stroke({
      width: selectionnee ? 3 : 1.5,
      color: selectionnee ? COULEUR_SELECTION : COULEUR_ZONE_FONCTIONNELLE,
    })
    return
  }
  const couleur = couleurZonePermacole(numero)
  if (numero != null && numero >= 6) {
    // Zone 6, nature à part : lavis léger + trame de hachures obliques.
    remplir(couleur, 0.14)
    tracerHachures(g, [points, ...trous], 9, 45)
    g.stroke({ width: 1, color: couleur, alpha: 0.7 })
  } else {
    remplir(couleur, 0.45)
  }
  for (const anneau of [points, ...trous]) tracerPolyligne(g, anneau, true)
  g.stroke({
    width: selectionnee ? 3 : 1,
    color: selectionnee ? COULEUR_SELECTION : assombrir(couleur),
  })
}

export interface OptionsContexte {
  selectionnee: boolean
  // Sens du vent à l'écran, pour une trame de vent.
  vent?: Point2D | null
  ecart: number
  vue?: { largeur: number; hauteur: number }
}

const ECART_VENT = 34

// Zone du territoire (spec 15.3) : aplat pour un terrain ou un pôle ; pour une
// contrainte, trame sur un lavis à peine teinté, qui laisse lire ce qu'elle recouvre.
export function dessinerZoneContexte(
  g: Graphics,
  geometrie: Geometrie,
  nature: string,
  icone: IconeRendu,
  camera: Camera,
  { selectionnee, vent, ecart, vue }: OptionsContexte,
) {
  if (geometrie.type !== 'polygone') return
  const [points, ...trous] = anneaux(geometrie).map((a) => a.map(([x, y]) => mondeVersEcran({ x, y }, camera)))
  const opacite = icone.trame ? 0.07 : nature === 'terrain' ? 0.62 : 0.34
  tracerPolyligne(g, points, true)
  g.fill({ color: icone.couleur, alpha: opacite })
  if (trous.length > 0) {
    for (const trou of trous) tracerPolyligne(g, trou, true)
    g.cut()
  }
  const contours = [points, ...trous]
  if (icone.trame === 'vent') {
    const angle = vent ? (Math.atan2(vent.y, vent.x) * 180) / Math.PI : 0
    tracerHachures(g, contours, ECART_VENT, angle, vue)
    g.stroke({ width: 1.2, color: icone.couleur, alpha: 0.6 })
    if (vent) dessinerFlecheVent(g, pointReference(geometrie), vent, icone.couleurContour, camera)
  } else if (icone.trame) {
    tracerHachures(g, contours, ecart, icone.angle ?? 45, vue)
    if (icone.trame === 'croisees') tracerHachures(g, contours, ecart, (icone.angle ?? 45) + 90, vue)
    g.stroke({ width: 1.2, color: icone.couleur, alpha: 0.65 })
  }
  for (const anneau of contours) {
    // Contrainte : contour tireté, pour ne pas se lire comme une limite de propriété.
    if (icone.trame) tracerPolylignePointillee(g, [...anneau, anneau[0]], 7, 5)
    else tracerPolyligne(g, anneau, true)
  }
  g.stroke({
    width: selectionnee ? 3.5 : nature === 'terrain' ? 2.2 : 1.5,
    color: selectionnee ? COULEUR_SELECTION : icone.couleurContour,
    join: 'round',
  })
}

function dessinerFlecheVent(g: Graphics, centre: Point2D, vent: Point2D, couleur: number, camera: Camera) {
  const c = mondeVersEcran(centre, camera)
  const n = Math.hypot(vent.x, vent.y) || 1
  const [ux, uy] = [vent.x / n, vent.y / n]
  const bout = (d: number, l = 0) => ({ x: c.x + ux * d - uy * l, y: c.y + uy * d + ux * l })
  tracerPolyligne(g, [bout(-30), bout(20)])
  g.stroke({ width: 5, color: couleur, cap: 'round' })
  tracerPolyligne(g, [bout(34), bout(14, 11), bout(14, -11)], true)
  g.fill(couleur)
}

// Échange entre deux lieux : flèche pleine, d'autant plus épaisse que la quantité est
// grande ; tiretée tant qu'elle n'est pas chiffrée. Liseré clair sur les fonds chargés.
export function dessinerFlecheEchange(
  g: Graphics,
  points: Point2D[],
  couleur: number,
  epaisseur: number | undefined,
  selectionnee: boolean,
) {
  if (points.length < 2) return
  const w = epaisseur ?? 2.5
  const col = selectionnee ? COULEUR_SELECTION : couleur
  const fin = points[points.length - 1]
  const tete = Math.max(11, w * 2.1)
  // Direction prise à la base de la pointe : les derniers pas d'un arc sont courts.
  const avant = [...points].reverse().find((p) => Math.hypot(p.x - fin.x, p.y - fin.y) >= tete) ?? points[0]
  const angle = Math.atan2(fin.y - avant.y, fin.x - avant.x)
  const corps = points.filter((p) => Math.hypot(p.x - fin.x, p.y - fin.y) > tete * 0.8)
  corps.push({ x: fin.x - tete * 0.8 * Math.cos(angle), y: fin.y - tete * 0.8 * Math.sin(angle) })
  tracerPolyligne(g, corps)
  g.stroke({ width: w + 3, color: 0xfdfbf5, alpha: 0.85, join: 'round' })
  if (epaisseur === undefined) tracerPolylignePointillee(g, corps, 9, 6)
  else tracerPolyligne(g, corps)
  g.stroke({ width: selectionnee ? w + 1.5 : w, color: col, join: 'round' })
  g.poly([
    fin.x, fin.y,
    ...[0.42, -0.42].flatMap((d) => [fin.x - tete * 1.25 * Math.cos(angle + d), fin.y - tete * 1.25 * Math.sin(angle + d)]),
  ])
  g.fill(col)
  g.stroke({ width: 1.2, color: 0xfdfbf5, join: 'round' })
}

// Zone de sol : teinte de sa texture, contour en points pour ne pas se confondre
// avec les zones du design.
export function dessinerZoneSol(
  g: Graphics,
  geometrie: Geometrie,
  attributs: ElementScenario['attributs'],
  camera: Camera,
  selectionnee: boolean,
) {
  if (geometrie.type !== 'polygone') return
  const points = geometrie.points.map(([x, y]) => mondeVersEcran({ x, y }, camera))
  tracerPolyligne(g, points, true)
  g.fill({ color: couleurSol(attributs), alpha: 0.5 })
  tracerPolylignePointillee(g, [...points, points[0]], 3, 4)
  g.stroke({ width: selectionnee ? 3 : 2, color: selectionnee ? COULEUR_SELECTION : COULEUR_CONTOUR_SOL })
}

// Sprite plat au point de référence (palier rapproché, spec 12.7 / 13.3).
export function dessinerSprite(g: Graphics, p: Point2D, icone: IconeRendu, taille = 7) {
  switch (icone.forme) {
    case 'goutte':
      g.circle(p.x, p.y + taille * 0.2, taille * 0.8)
      g.fill(icone.couleur)
      g.moveTo(p.x, p.y - taille * 1.2)
      g.lineTo(p.x - taille * 0.55, p.y - taille * 0.1)
      g.lineTo(p.x + taille * 0.55, p.y - taille * 0.1)
      g.closePath()
      g.fill(icone.couleur)
      break
    case 'carre':
      g.rect(p.x - taille * 0.8, p.y - taille * 0.8, taille * 1.6, taille * 1.6)
      g.fill(icone.couleur)
      break
    case 'losange':
      g.moveTo(p.x, p.y - taille)
      g.lineTo(p.x + taille, p.y)
      g.lineTo(p.x, p.y + taille)
      g.lineTo(p.x - taille, p.y)
      g.closePath()
      g.fill(icone.couleur)
      break
    case 'trait':
      g.rect(p.x - taille, p.y - 1.5, taille * 2, 3)
      g.fill(icone.couleur)
      break
    case 'etoile': {
      for (const [dx, dy] of [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ]) {
        g.moveTo(p.x, p.y)
        g.lineTo(p.x + dx * taille + dy * taille * 0.35, p.y + dy * taille + dx * taille * 0.35)
        g.lineTo(p.x + dx * taille - dy * taille * 0.35, p.y + dy * taille - dx * taille * 0.35)
        g.closePath()
        g.fill(icone.couleur)
      }
      break
    }
    default:
      g.circle(p.x, p.y, taille * 0.85)
      g.fill(icone.couleur)
  }
  g.stroke({ width: 1, color: icone.couleurContour })
}

// Flèche de flux : relation logique entre points de référence, ou le long du
// chemin rattaché (spec 7.2).
export function dessinerFleche(
  g: Graphics,
  points: Point2D[],
  couleur: number,
  selectionnee: boolean,
) {
  if (points.length < 2) return
  tracerPolylignePointillee(g, points, 6, 5)
  g.stroke({ width: selectionnee ? 3 : 1.8, color: selectionnee ? COULEUR_SELECTION : couleur })
  const fin = points[points.length - 1]
  const avant = points[points.length - 2]
  const angle = Math.atan2(fin.y - avant.y, fin.x - avant.x)
  const l = 10
  g.moveTo(fin.x, fin.y)
  g.lineTo(fin.x - l * Math.cos(angle - 0.45), fin.y - l * Math.sin(angle - 0.45))
  g.moveTo(fin.x, fin.y)
  g.lineTo(fin.x - l * Math.cos(angle + 0.45), fin.y - l * Math.sin(angle + 0.45))
  g.stroke({ width: selectionnee ? 3 : 1.8, color: selectionnee ? COULEUR_SELECTION : couleur })
}

// Flèche pleine (non tiretée) à épaisseur paramétrée : flèches de pente et
// vecteurs de pente. L'épaisseur encode l'intensité (gradient / pente).
export function dessinerFlecheSolide(
  g: Graphics,
  points: Point2D[],
  couleur: number,
  epaisseur: number,
  selectionnee: boolean,
) {
  if (points.length < 2) return
  const w = selectionnee ? epaisseur + 1.5 : epaisseur
  const col = selectionnee ? COULEUR_SELECTION : couleur
  tracerPolyligne(g, points)
  g.stroke({ width: w, color: col })
  const fin = points[points.length - 1]
  const avant = points[points.length - 2]
  const angle = Math.atan2(fin.y - avant.y, fin.x - avant.x)
  const l = Math.max(8, w * 2.2)
  g.moveTo(fin.x, fin.y)
  g.lineTo(fin.x - l * Math.cos(angle - 0.42), fin.y - l * Math.sin(angle - 0.42))
  g.moveTo(fin.x, fin.y)
  g.lineTo(fin.x - l * Math.cos(angle + 0.42), fin.y - l * Math.sin(angle + 0.42))
  g.stroke({ width: w, color: col })
}

const TAILLE_TUILE = 160 // doit correspondre à TAILLE du registre de textures

function hexVersNombre(hex: string): number {
  return parseInt(hex.replace('#', ''), 16) || 0
}

// Remplit un contour avec une texture tuilée, teintée à `couleurHex`.
function remplirTexture(
  g: Graphics,
  contour: Point2D[],
  slug: string | null | undefined,
  couleurHex: string,
  camera: Camera,
) {
  if (!slug) return
  const tex = texturePixi(slug, couleurHex)
  if (!tex) return
  const echelle = definitionTexture(slug)?.echelleMonde ?? 2
  const tuileEcran = echelle * 2 * DEMI_LARGEUR_TUILE * camera.zoom
  const s = tuileEcran / TAILLE_TUILE
  tracerPolyligne(g, contour, true)
  g.fill({ texture: tex, matrix: new Matrix().scale(s, s), alpha: 0.95 })
}

interface ApparenceElement {
  type_catalogue: string
  attributs: Record<string, unknown> | null
  couleur?: string | null
  texture?: string | null
  texture_secondaire?: string | null
  couleur_secondaire?: string | null
}

// Surface (polygone/cercle/ellipse) avec couleur propre et/ou texture(s).
function dessinerSurfaceApparence(
  g: Graphics,
  element: ApparenceElement,
  geometrie: Geometrie,
  icone: IconeRendu,
  camera: Camera,
  options: OptionsDessin,
) {
  const contour = contourEcran(geometrie, camera)
  const couleurNum = element.couleur ? hexVersNombre(element.couleur) : icone.couleur
  const couleurHex = element.couleur ?? `#${icone.couleur.toString(16).padStart(6, '0')}`
  const trait = options.selectionnee ? 3 : 1.5
  const couleurContour = options.selectionnee ? COULEUR_SELECTION : icone.couleurContour

  tracerPolyligne(g, contour, true)
  g.fill({ color: couleurNum, alpha: element.texture ? 0.4 : 0.55 })
  remplirTexture(g, contour, element.texture, couleurHex, camera)
  remplirTexture(g, contour, element.texture_secondaire, element.couleur_secondaire ?? '#c0392b', camera)
  tracerPolyligne(g, contour, true)
  g.stroke({ width: trait, color: couleurContour })
}

// Dessin complet d'un élément : cas topologiques (flèche de pente, zone pentue),
// apparence des surfaces (couleur propre / textures), sinon rendu standard.
// Partagé entre le canevas interactif et le rendu hors-écran.
export function dessinerElement(
  g: Graphics,
  element: ApparenceElement,
  geometrie: Geometrie,
  icone: IconeRendu,
  camera: Camera,
  options: OptionsDessin,
) {
  const attributs = element.attributs

  if (element.type_catalogue === 'fleche_pente' && geometrie.type === 'ligne' && !options.reduitEnPoint) {
    const pts = pointsAffichage(geometrie).map(([x, y]) => mondeVersEcran({ x, y }, camera))
    dessinerFlecheSolide(
      g,
      pts,
      icone.couleur,
      epaisseurPente(lireNombre(attributs, 'pente_pct', PENTE_DEFAUT)),
      options.selectionnee,
    )
    return
  }

  if (geometrie.type === 'ligne' && !options.reduitEnPoint) {
    const demiLargeur = demiLargeurCellules(attributs, options.tailleCelluleM)
    if (demiLargeur && dessinerRuban(g, geometrie, demiLargeur, icone, camera, options)) return
  }

  const surface =
    geometrie.type === 'polygone' || geometrie.type === 'cercle' || geometrie.type === 'ellipse'
  const aApparence = !!(element.couleur || element.texture || element.texture_secondaire)
  if (surface && aApparence && !options.reduitEnPoint && !options.traitEsquisse) {
    dessinerSurfaceApparence(g, element, geometrie, icone, camera, options)
    return
  }

  dessinerGeometrie(g, geometrie, icone, camera, options)

  if (element.type_catalogue === 'zone_pentue' && geometrie.type === 'polygone' && !options.reduitEnPoint) {
    const ep = epaisseurPente(lireNombre(attributs, 'pente_pct', PENTE_DEFAUT))
    const fleches = flechesZonePentue(
      geometrie.points,
      lireTexte(attributs, 'type_pente', TYPE_PENTE_DEFAUT),
      lireNombre(attributs, 'orientation_deg', 0),
    )
    for (const [a, b] of fleches) {
      dessinerFlecheSolide(
        g,
        [mondeVersEcran(a, camera), mondeVersEcran(b, camera)],
        icone.couleurContour,
        ep,
        false,
      )
    }
  }
}

// Badge de signalement : forme distincte (triangle), teinte bleue (spec 13.4).
export function dessinerBadge(g: Graphics, p: Point2D) {
  const t = 9
  g.moveTo(p.x, p.y - t)
  g.lineTo(p.x + t, p.y + t * 0.7)
  g.lineTo(p.x - t, p.y + t * 0.7)
  g.closePath()
  g.fill(COULEUR_BADGE)
  g.rect(p.x - 1.2, p.y - t * 0.45, 2.4, t * 0.75)
  g.fill(0xfdfbf5)
  g.circle(p.x, p.y + t * 0.45, 1.4)
  g.fill(0xfdfbf5)
}

// Alerte posée à l'endroit concerné (pente inversée) : triangle ambre, distinct
// du badge bleu des signalements.
export function dessinerAlerte(g: Graphics, p: Point2D) {
  const t = 10
  g.poly([p.x, p.y - t, p.x + t, p.y + t * 0.75, p.x - t, p.y + t * 0.75])
  g.fill(COULEUR_ALERTE)
  g.stroke({ width: 1.4, color: COULEUR_ALERTE_TRAIT, join: 'round' })
  g.rect(p.x - 1.1, p.y - t * 0.45, 2.2, t * 0.65)
  g.fill(COULEUR_ALERTE_TRAIT)
  g.circle(p.x, p.y + t * 0.45, 1.3)
  g.fill(COULEUR_ALERTE_TRAIT)
}

// Repères de piquetage d'une baissière : losange du point clé, ronds des bouts.
export function dessinerPointCle(g: Graphics, p: Point2D) {
  g.poly([p.x, p.y - 5, p.x + 5, p.y, p.x, p.y + 5, p.x - 5, p.y])
  g.fill(0xfdfbf5)
  g.stroke({ width: 1.6, color: COULEUR_BAISSIERE })
}

export function dessinerExtremite(g: Graphics, p: Point2D) {
  g.circle(p.x, p.y, 3.2)
  g.fill(0xfdfbf5)
  g.stroke({ width: 1.6, color: COULEUR_BAISSIERE })
}

// Trop-plein : trait pointé vers la baissière qui reçoit l'eau en excès.
export function dessinerTropPlein(g: Graphics, chemin: Point2D[]) {
  g.moveTo(chemin[0].x, chemin[0].y)
  for (const p of chemin.slice(1)) g.lineTo(p.x, p.y)
  g.stroke({ width: 2, color: COULEUR_BAISSIERE, alpha: 0.85 })
  const bout = chemin[chemin.length - 1]
  // Direction prise un peu en arrière : les derniers pas sont trop courts.
  const avant = [...chemin].reverse().find((p) => Math.hypot(p.x - bout.x, p.y - bout.y) > 6) ?? chemin[0]
  const angle = Math.atan2(bout.y - avant.y, bout.x - avant.x)
  g.poly(
    [0, 2.6, -2.6].flatMap((d) => {
      const l = d === 0 ? 0 : 8
      return [bout.x + l * Math.cos(angle + d), bout.y + l * Math.sin(angle + d)]
    }),
  )
  g.fill(COULEUR_BAISSIERE)
}

// Pastille « ressources liées » (spec 10.5) : rond bois cerclé, deux maillons
// de chaîne (lien vers d'autres outils via l'ERP). Forme distincte du badge de
// signalement (triangle bleu).
export function dessinerPastilleRessources(g: Graphics, p: Point2D) {
  const r = 7.5
  g.circle(p.x, p.y, r)
  g.fill(COULEUR_RESSOURCES)
  g.circle(p.x, p.y, r)
  g.stroke({ width: 1.5, color: 0xfdfbf5 })
  for (const d of [-1.6, 1.6]) {
    g.roundRect(p.x + d - 2.6, p.y - d - 1.6, 5.2, 3.2, 1.6)
    g.stroke({ width: 1.3, color: 0xfdfbf5 })
  }
}

// Icône « commentaires » (bulle) au-dessus du point de référence d'un élément :
// non lus = bulle orangée avec point rouge ; lus = bulle papier cerclée bois.
// Bulle des commentaires : orangée avec un point rouge s'il y a des non-lus ;
// lignes de texte si des fils restent ouverts, coche si tous sont traités.
export function dessinerPastilleCommentaires(g: Graphics, p: Point2D, { nonLu, traite }: EtatCommentairesElement) {
  const fond = nonLu ? COULEUR_COMMENTAIRE_NON_LU : COULEUR_COMMENTAIRE_LU
  const trait = nonLu ? 0xfdfbf5 : COULEUR_COMMENTAIRE_TRAIT
  const bulle = () => {
    g.roundRect(p.x - 8, p.y - 6.5, 16, 11.5, 3.5)
    g.poly([p.x - 4, p.y + 4.5, p.x - 5.5, p.y + 8.5, p.x + 0.5, p.y + 4.5])
  }
  bulle()
  g.fill(fond)
  bulle()
  g.stroke({ width: 1.4, color: nonLu ? 0xfdfbf5 : COULEUR_COMMENTAIRE_TRAIT })
  if (traite) {
    g.moveTo(p.x - 3.8, p.y - 0.9)
    g.lineTo(p.x - 1, p.y + 1.9)
    g.lineTo(p.x + 4, p.y - 3.4)
    g.stroke({ width: 2, color: nonLu ? 0xfdfbf5 : COULEUR_COMMENTAIRE_TRAITE, cap: 'round', join: 'round' })
  } else {
    for (const [dy, l] of [[-2.2, 9], [0.8, 6]] as const) {
      g.moveTo(p.x - 4.5, p.y + dy)
      g.lineTo(p.x - 4.5 + l, p.y + dy)
    }
    g.stroke({ width: 1.3, color: trait })
  }
  if (nonLu) {
    g.circle(p.x + 7.5, p.y - 6, 3.2)
    g.fill(0xc0392b)
    g.circle(p.x + 7.5, p.y - 6, 3.2)
    g.stroke({ width: 1.2, color: 0xfdfbf5 })
  }
}
