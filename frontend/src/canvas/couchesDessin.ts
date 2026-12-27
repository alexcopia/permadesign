// Couches de dessin « utilitaires » du canvas (sol/grille, poignées, aperçu de
// pose, rectangle de sélection, repère de clic). Fonctions pures sur un
// Graphics Pixi : IsoCanvas les enveloppe dans des callbacks `draw`.

import type { Graphics, Texture } from 'pixi.js'

import type { Geometrie, Terrain } from '../api/client'
import type { EmpriseLocale } from '../utils/cadastre'
import { localVersGrille } from '../utils/geo'
import { dessinerFleche, projeterCercle, projeterEllipse, tracerPolyligne } from './dessin'
import { type Contour, type Emprise, sommetsSol } from './emprise'
import { contourPolygoneArrondi } from './geometrieUtils'
import { poigneesPour } from './hitTest'
import { COULEUR_CONTOUR_ZONE, COULEUR_FLUX, COULEUR_GRILLE, COULEUR_SELECTION, COULEUR_SOL } from './iconRegistry'
import { type Camera, mondeVersEcran, type Point2D } from './projection'

// Au-delà de ce nombre de lignes par axe (dans la partie visible), la grille
// visuelle n'est pas dessinée (garde-fou de performance).
const LIGNES_GRILLE_MAX = 400

// Sol (parcelle ou rectangle d'emprise), grille visuelle au pas `pas` (0 = pas
// de grille ; distincte de la grille d'accrochage) et contour de parcelle. La
// grille n'est tracée que sur `visible` (partie de l'emprise à l'écran, null =
// hors champ), alignée sur l'origine de l'emprise quel que soit le cadrage.
export function dessinerSolEtGrille(
  g: Graphics,
  camera: Camera,
  contour: Contour | null,
  emprise: Emprise,
  pas: number,
  visible: Emprise | null = emprise,
) {
  g.clear()
  const coin = (x: number, y: number) => mondeVersEcran({ x, y }, camera)
  const { minX, maxX, minY, maxY } = emprise

  const solEcran = sommetsSol(contour, emprise).map(([x, y]) => coin(x, y))
  g.moveTo(solEcran[0].x, solEcran[0].y)
  for (const p of solEcran.slice(1)) g.lineTo(p.x, p.y)
  g.closePath()
  g.fill(COULEUR_SOL)

  if (pas > 0 && visible) {
    // Première ligne du réseau (origine ceil(min), pas `pas`) dans la zone visible.
    const premiere = (origine: number, debut: number) =>
      origine + Math.max(0, Math.ceil((debut - origine) / pas)) * pas
    const x0 = premiere(Math.ceil(minX), visible.minX)
    const x1 = Math.floor(visible.maxX)
    const y0 = premiere(Math.ceil(minY), visible.minY)
    const y1 = Math.floor(visible.maxY)
    if ((x1 - x0) / pas <= LIGNES_GRILLE_MAX && (y1 - y0) / pas <= LIGNES_GRILLE_MAX) {
      for (let i = x0; i <= x1; i += pas) {
        const a = coin(i, minY)
        const b = coin(i, maxY)
        g.moveTo(a.x, a.y)
        g.lineTo(b.x, b.y)
      }
      for (let j = y0; j <= y1; j += pas) {
        const a = coin(minX, j)
        const b = coin(maxX, j)
        g.moveTo(a.x, a.y)
        g.lineTo(b.x, b.y)
      }
      g.stroke({ width: 1, color: COULEUR_GRILLE })
    }
  }

  // Contour de la parcelle en trait marqué.
  if (contour) {
    g.moveTo(solEcran[0].x, solEcran[0].y)
    for (const p of solEcran.slice(1)) g.lineTo(p.x, p.y)
    g.closePath()
    g.stroke({ width: 2, color: COULEUR_CONTOUR_ZONE })
  }
}

// Image du cadastre posée sur le sol : la projection étant affine, trois coins suffisent.
export function dessinerCadastre(
  g: Graphics,
  texture: Texture,
  { estMin, estMax, nordMin, nordMax }: EmpriseLocale,
  terrain: Pick<Terrain, 'taille_cellule_m' | 'rotation_deg'>,
  camera: Camera,
) {
  const { width: l, height: h } = texture
  const coin = (est: number, nord: number) => mondeVersEcran(localVersGrille({ est, nord }, terrain), camera)
  const no = coin(estMin, nordMax)
  const ne = coin(estMax, nordMax)
  const so = coin(estMin, nordMin)
  g.clear()
  g.setTransform((ne.x - no.x) / l, (ne.y - no.y) / l, (so.x - no.x) / h, (so.y - no.y) / h, no.x, no.y)
  g.texture(texture, 0xffffff, 0, 0, l, h)
}

// Poignées d'édition (sommets, centre, axes…) de la géométrie sélectionnée.
export function dessinerPoignees(g: Graphics, geometrie: Geometrie, camera: Camera) {
  for (const { position } of poigneesPour(geometrie)) {
    const p = mondeVersEcran(position, camera)
    g.circle(p.x, p.y, 6)
    g.fill(0xfdfbf5)
    g.stroke({ width: 2, color: COULEUR_SELECTION })
  }
}

// Lien source → curseur pendant la création d'un flux.
export function dessinerLienFlux(g: Graphics, source: Point2D, curseur: Point2D, camera: Camera) {
  dessinerFleche(g, [mondeVersEcran(source, camera), mondeVersEcran(curseur, camera)], COULEUR_FLUX, true)
}

function dessinerPointsPoses(g: Graphics, trace: [number, number][], couleur: number, camera: Camera) {
  for (const [x, y] of trace) {
    const p = mondeVersEcran({ x, y }, camera)
    g.circle(p.x, p.y, 3.5)
    g.fill(couleur)
  }
}

// Aperçu de la pose en cours : pastille sous le curseur (point, ou avant le
// premier clic), segment(s) déjà posés, ou forme pleine semi-transparente.
export function dessinerApercuPose(
  g: Graphics,
  opts: {
    primitive: string
    geometrie: Geometrie | null
    trace: [number, number][]
    curseur: Point2D
    couleur: number
    camera: Camera
  },
) {
  const { primitive, geometrie: geo, trace, curseur, couleur, camera } = opts
  if (primitive === 'point' || (!geo && trace.length === 0)) {
    const p = mondeVersEcran(curseur, camera)
    g.circle(p.x, p.y, primitive === 'point' ? 9 * Math.sqrt(camera.zoom) : 4)
    g.fill({ color: couleur, alpha: 0.55 })
    return
  }
  if (!geo) {
    // Polygone libre avec un seul point posé : on fixe déjà ce point et on
    // trace le segment vers le curseur (le remplissage attend 3 points).
    const chaine = [...trace, [curseur.x, curseur.y] as [number, number]].map(([x, y]) =>
      mondeVersEcran({ x, y }, camera),
    )
    tracerPolyligne(g, chaine)
    g.stroke({ width: 2, color: couleur })
    dessinerPointsPoses(g, trace, couleur, camera)
    return
  }
  if (geo.type === 'ligne') {
    tracerPolyligne(
      g,
      geo.points.map(([x, y]) => mondeVersEcran({ x, y }, camera)),
    )
    g.stroke({ width: 2, color: couleur })
    dessinerPointsPoses(g, trace, couleur, camera)
    return
  }
  const contour =
    geo.type === 'cercle'
      ? projeterCercle({ x: geo.centre_x, y: geo.centre_y }, geo.rayon, camera)
      : geo.type === 'ellipse'
        ? projeterEllipse({ x: geo.centre_x, y: geo.centre_y }, geo.rayon_x, geo.rayon_y, geo.rotation ?? 0, camera)
        : geo.type === 'polygone'
          ? ((geo.rayon_angles ?? 0) > 0
              ? contourPolygoneArrondi(geo.points, geo.rayon_angles ?? 0)
              : geo.points.map(([x, y]) => ({ x, y }))
            ).map((p) => mondeVersEcran(p, camera))
          : []
  tracerPolyligne(g, contour, true)
  g.fill({ color: couleur, alpha: 0.3 })
  g.stroke({ width: 1.5, color: couleur })
  dessinerPointsPoses(g, trace, couleur, camera)
}

// Rectangle de sélection (coordonnées écran).
export function dessinerRectangleSelection(g: Graphics, a: Point2D, b: Point2D) {
  g.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y))
  g.fill({ color: COULEUR_SELECTION, alpha: 0.08 })
  g.stroke({ width: 1, color: COULEUR_SELECTION })
}

// Repère « + » discret sur le point cliqué en terrain vide (suit pan/zoom).
export function dessinerMarqueur(g: Graphics, monde: Point2D, camera: Camera) {
  const p = mondeVersEcran(monde, camera)
  const r = 7
  g.moveTo(p.x - r, p.y)
  g.lineTo(p.x + r, p.y)
  g.moveTo(p.x, p.y - r)
  g.lineTo(p.x, p.y + r)
  g.stroke({ width: 1.5, color: COULEUR_SELECTION, alpha: 0.7 })
}
