// Rendu hors-écran d'une vue (sous-ensemble d'éléments/flux) en image PNG, pour
// le rapport ODT. Réutilise les fonctions de dessin du canevas et un cadrage
// commun à toutes les vues d'un même scénario, sans perturber l'UI live.

import { Application, Container, Graphics, Rectangle, Text } from 'pixi.js'

import type { Catalogue, ElementScenario, FluxScenario, Geometrie } from '../../api/client'
import { couleurRessource, epaisseursFlux, rangsFlux, ressourceDuFlux, traceEchange } from '../../utils/echanges'
import { directionVent, ecartHachures, etiquetteContexte, iconeDElement, OMBRE_PORTEE } from '../../utils/semiologie'
import { COULEUR_CONTOUR_SOL, etiquetteSol } from '../../utils/sols'
import { estContexte } from '../../utils/territoire'
import {
  dessinerElement,
  dessinerFleche,
  dessinerFlecheEchange,
  dessinerZone,
  dessinerZoneContexte,
  dessinerZoneSol,
  tracerPolyligne,
} from '../dessin'
import { pointReference } from '../geometrieUtils'
import { COULEUR_FLUX } from '../iconRegistry'
import {
  type Camera,
  cadrer,
  DEMI_LARGEUR_TUILE,
  directionEcran,
  mondeVersEcran,
  type Point2D,
} from '../projection'
import { lireNombre } from '../topo'

const COULEUR_FOND = 0xf6f3ec
const LARGEUR = 1100
const HAUTEUR = 760

const STYLE_ZONE = {
  fontFamily: 'system-ui, sans-serif',
  fontSize: 14,
  fontWeight: '700' as const,
  fill: 0x2e4429,
  stroke: { color: 0xf6f3ec, width: 3 },
}
const STYLE_ALTITUDE = {
  fontFamily: 'system-ui, sans-serif',
  fontSize: 13,
  fontWeight: '600' as const,
  fill: 0x7a6440,
  stroke: { color: 0xf6f3ec, width: 3 },
}

// Les quatre coins : en perspective, la largeur vient des deux autres que la hauteur.
const coins = (x: number, y: number, r: number): Point2D[] =>
  [[-r, -r], [r, -r], [r, r], [-r, r]].map(([dx, dy]) => ({ x: x + dx, y: y + dy }))

// Points monde qui délimitent une géométrie (pour le cadrage).
export function pointsGeometrie(geometrie: Geometrie): Point2D[] {
  switch (geometrie.type) {
    case 'point':
      return [{ x: geometrie.x, y: geometrie.y }]
    case 'cercle':
      return coins(geometrie.centre_x, geometrie.centre_y, geometrie.rayon)
    case 'ellipse':
      return coins(geometrie.centre_x, geometrie.centre_y, Math.max(geometrie.rayon_x, geometrie.rayon_y))
    case 'polygone':
    case 'ligne':
      return geometrie.points.map(([x, y]) => ({ x, y }))
  }
}

export interface DonneesRendu {
  aDessiner: ElementScenario[] // éléments effectivement dessinés dans cette vue
  flux: FluxScenario[] // flux dessinés
  elementsParId: Map<number, ElementScenario> // tous les éléments (extrémités de flux)
  catalogue: Catalogue
  pointsCadrage: Point2D[] // cadrage commun à toutes les vues du scénario
  rotationDeg: number // orientation du terrain (boussole)
  tailleCelluleM: number // taille d'une cellule (échelle)
  territoire: boolean // vu du dessus, échanges pondérés
  parcelle?: [number, number][] | null // contour dessiné en fond
}

// Choisit un nombre « rond » de cellules pour que l'échelle mesure ~100 px.
function choisirPas(zoom: number): number {
  const nices = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]
  let best = 1
  let bestDiff = Infinity
  for (const n of nices) {
    const largeur = 2 * DEMI_LARGEUR_TUILE * zoom * n
    const diff = Math.abs(largeur - 100)
    if (largeur >= 35 && diff < bestDiff) {
      best = n
      bestDiff = diff
    }
  }
  return best
}

// Boussole (haut-droite) orientée selon rotation_deg, et échelle en losange iso
// d'une cellule (bas-gauche), sur toutes les illustrations du rapport.
function dessinerBoussoleEtEchelle(
  racine: Container,
  camera: Camera,
  rotationDeg: number,
  tailleCelluleM: number,
) {
  // --- Boussole ---
  const cx = LARGEUR - 62
  const cy = 62
  const rot = (rotationDeg * Math.PI) / 180
  const nordMonde = { x: Math.sin(rot), y: -Math.cos(rot) }
  const dir = directionEcran(nordMonde, camera)
  const angle = Math.atan2(dir.y, dir.x)
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const pcos = Math.cos(angle + Math.PI / 2)
  const psin = Math.sin(angle + Math.PI / 2)
  const rTip = 24
  const larg = 7
  const tip = { x: cx + rTip * cos, y: cy + rTip * sin }
  const base = { x: cx - rTip * cos, y: cy - rTip * sin }
  const g1 = { x: cx + larg * pcos, y: cy + larg * psin }
  const g2 = { x: cx - larg * pcos, y: cy - larg * psin }
  const g = new Graphics()
  g.circle(cx, cy, 34).fill({ color: 0xfdfbf5, alpha: 0.85 }).stroke({ width: 1.5, color: 0xd9d2c0 })
  g.poly([base.x, base.y, g1.x, g1.y, g2.x, g2.y]).fill(0x8f8779)
  g.poly([tip.x, tip.y, g1.x, g1.y, g2.x, g2.y]).fill(0xc07b3a)
  racine.addChild(g)
  const nord = new Text({
    text: 'N',
    style: { fontFamily: 'system-ui, sans-serif', fontSize: 16, fontWeight: '700', fill: 0x3a372f },
  })
  nord.anchor.set(0.5)
  nord.x = cx + 30 * cos
  nord.y = cy + 30 * sin
  racine.addChild(nord)

  // --- Échelle (losange iso d'un pas de cellules) ---
  const pas = choisirPas(camera.zoom)
  // La cellule telle que la vue la montre : losange, ou carré vu du dessus.
  const coins = [[0, 0], [pas, 0], [pas, pas], [0, pas]].map(([x, y]) => mondeVersEcran({ x, y }, camera))
  const [gauche, droite] = [Math.min(...coins.map((c) => c.x)), Math.max(...coins.map((c) => c.x))]
  const [haut, bas] = [Math.min(...coins.map((c) => c.y)), Math.max(...coins.map((c) => c.y))]
  const w = droite - gauche
  const ec = { x: 48 + w / 2, y: HAUTEUR - 48 - (bas - haut) / 2 }
  const ge = new Graphics()
  ge.poly(coins.flatMap((c) => [c.x - gauche + 48, c.y - bas + HAUTEUR - 48]))
    .fill({ color: 0x5d8a54, alpha: 0.2 })
    .stroke({ width: 1.5, color: 0x3c5c36 })
  racine.addChild(ge)
  const metres = tailleCelluleM * pas
  const label = new Text({
    text: `${Number.isInteger(metres) ? metres : metres.toFixed(1)} m`,
    style: {
      fontFamily: 'system-ui, sans-serif',
      fontSize: 14,
      fontWeight: '600',
      fill: 0x2e4429,
      stroke: { color: 0xf6f3ec, width: 3 },
    },
  })
  label.x = ec.x + w / 2 + 8
  label.y = ec.y - 9
  racine.addChild(label)
}

let appPartagee: Application | null = null

async function obtenirApp(): Promise<Application> {
  if (!appPartagee) {
    appPartagee = new Application()
    await appPartagee.init({
      width: LARGEUR,
      height: HAUTEUR,
      backgroundColor: COULEUR_FOND,
      antialias: true,
      preserveDrawingBuffer: true,
    })
  }
  return appPartagee
}

// Le cadre seul : ce qui en déborde agrandirait l'image, sans fond.
function extraire(app: Application, racine: Container): string {
  const frame = new Rectangle(0, 0, LARGEUR, HAUTEUR)
  return (app.renderer.extract.canvas({ target: racine, frame }) as HTMLCanvasElement).toDataURL('image/png')
}

// Contour de la parcelle, sous le reste du dessin.
function dessinerParcelle(g: Graphics, contour: [number, number][], camera: Camera) {
  const pts = contour.map(([x, y]) => mondeVersEcran({ x, y }, camera))
  tracerPolyligne(g, pts, true)
  g.fill({ color: 0x9db98f, alpha: 0.35 })
  tracerPolyligne(g, pts, true)
  g.stroke({ width: 2.5, color: 0x5c6f4f })
}

// Rend la vue et renvoie une data URL PNG.
export async function rendreVue(donnees: DonneesRendu): Promise<string> {
  const app = await obtenirApp()
  const points = donnees.pointsCadrage.length
    ? donnees.pointsCadrage
    : [
        { x: 0, y: 0 },
        { x: 10, y: 10 },
      ]
  const camera = cadrer(points, LARGEUR, HAUTEUR, donnees.territoire)
  const typesParSlug = new Map(donnees.catalogue.types.map((t) => [t.slug, t]))
  const estZone = (e: ElementScenario) => typesParSlug.get(e.type_catalogue)?.est_zone ?? null

  const racine = new Container()

  // Fond (l'extraction d'un conteneur est transparente par défaut).
  const fond = new Graphics()
  fond.rect(0, 0, LARGEUR, HAUTEUR).fill(COULEUR_FOND)
  racine.addChild(fond)

  const g = new Graphics()
  racine.addChild(g)
  if (donnees.parcelle) dessinerParcelle(g, donnees.parcelle, camera)

  const contexte = (e: ElementScenario) => {
    const type = typesParSlug.get(e.type_catalogue)
    const vent = directionVent(e.attributs, donnees.rotationDeg)
    dessinerZoneContexte(g, e.geometrie, type?.est_zone ?? '', iconeDElement(type, e.attributs), camera, {
      selectionnee: false,
      vent: vent && directionEcran(vent, camera),
      ecart: ecartHachures(e.attributs),
      vue: { largeur: LARGEUR, hauteur: HAUTEUR },
    })
  }

  // Zones d'abord (fond), puis flux, puis éléments par-dessus.
  for (const e of donnees.aDessiner) {
    const z = estZone(e)
    if (!z || z === 'secteur') continue
    if (estContexte(typesParSlug.get(e.type_catalogue))) {
      contexte(e)
      continue
    }
    if (z === 'sol') {
      dessinerZoneSol(g, e.geometrie, e.attributs, camera, false)
      continue
    }
    const numero = e.attributs?.numero_zone != null ? Number(e.attributs.numero_zone) : null
    dessinerZone(g, e.geometrie, z === 'fonctionnelle', numero, camera, false)
  }
  // Trames des contraintes, par-dessus les aplats.
  for (const e of donnees.aDessiner) if (estZone(e) === 'secteur') contexte(e)
  const epaisseurs = epaisseursFlux(donnees.flux)
  const rangs = rangsFlux(donnees.flux)
  for (const f of donnees.flux) {
    const src = donnees.elementsParId.get(f.source_id)
    const dst = donnees.elementsParId.get(f.destination_id)
    if (!src || !dst) continue
    if (donnees.territoire) {
      const trace = traceEchange(src, dst, rangs.get(f.id)).map((p) => mondeVersEcran(p, camera))
      dessinerFlecheEchange(g, trace, couleurRessource(ressourceDuFlux(f)), epaisseurs.get(f.id), false)
      continue
    }
    dessinerFleche(
      g,
      [
        mondeVersEcran(pointReference(src.geometrie), camera),
        mondeVersEcran(pointReference(dst.geometrie), camera),
      ],
      COULEUR_FLUX,
      false,
    )
  }
  for (const e of donnees.aDessiner) {
    if (estZone(e)) continue
    dessinerElement(g, e, e.geometrie, iconeDElement(typesParSlug.get(e.type_catalogue), e.attributs), camera, {
      selectionnee: false,
      traitEsquisse: false,
      reduitEnPoint: false,
      tailleCelluleM: donnees.tailleCelluleM,
    })
  }

  // Libellés : numéro de zone et altitude des courbes de niveau.
  for (const e of donnees.aDessiner) {
    const z = estZone(e)
    if (z === 'permacole') {
      const numero = e.attributs?.numero_zone
      ajouterTexte(racine, `Z${numero != null ? Number(numero) : '?'}`, pointReference(e.geometrie), camera, STYLE_ZONE)
    } else if (estContexte(typesParSlug.get(e.type_catalogue))) {
      if (e.type_catalogue === OMBRE_PORTEE) continue
      const texte = z === 'terrain' ? (e.nom ?? '') : etiquetteContexte(e, typesParSlug.get(e.type_catalogue))
      ajouterTexte(racine, texte, pointReference(e.geometrie), camera, { ...STYLE_ZONE, fill: 0x2f2d29 })
    } else if (z === 'sol') {
      ajouterTexte(racine, etiquetteSol(e), pointReference(e.geometrie), camera, { ...STYLE_ZONE, fill: COULEUR_CONTOUR_SOL })
    } else if (z === 'fonctionnelle') {
      ajouterTexte(racine, e.nom ?? 'zone', pointReference(e.geometrie), camera, { ...STYLE_ZONE, fill: 0x3d5266 })
    } else if (e.type_catalogue === 'ligne_niveau') {
      const alt = lireNombre(e.attributs, 'altitude', NaN)
      if (Number.isFinite(alt)) {
        ajouterTexte(racine, `${alt} m`, pointReference(e.geometrie), camera, STYLE_ALTITUDE)
      }
    }
  }

  dessinerBoussoleEtEchelle(racine, camera, donnees.rotationDeg, donnees.tailleCelluleM)

  const url = extraire(app, racine)
  racine.destroy({ children: true })
  return url
}

function ajouterTexte(
  parent: Container,
  texte: string,
  positionMonde: Point2D,
  camera: ReturnType<typeof cadrer>,
  style: Record<string, unknown>,
) {
  const p = mondeVersEcran(positionMonde, camera)
  const t = new Text({ text: texte, style })
  t.anchor.set(0.5)
  t.x = p.x
  t.y = p.y
  parent.addChild(t)
}

// Image du contour de la parcelle (forme polygonale du terrain) pour la
// présentation du terrain dans le rapport.
export async function rendreContourTerrain(
  contour: [number, number][],
  rotationDeg: number,
  tailleCelluleM: number,
): Promise<string> {
  const app = await obtenirApp()
  const camera = cadrer(
    contour.map(([x, y]) => ({ x, y })),
    LARGEUR,
    HAUTEUR,
  )
  const racine = new Container()
  const fond = new Graphics()
  fond.rect(0, 0, LARGEUR, HAUTEUR).fill(COULEUR_FOND)
  racine.addChild(fond)
  const g = new Graphics()
  dessinerParcelle(g, contour, camera)
  racine.addChild(g)
  dessinerBoussoleEtEchelle(racine, camera, rotationDeg, tailleCelluleM)
  const url = extraire(app, racine)
  racine.destroy({ children: true })
  return url
}

// Points de cadrage d'un scénario : toutes les géométries + le contour du terrain.
export function pointsCadrageScenario(
  elements: ElementScenario[],
  contour: [number, number][] | null,
): Point2D[] {
  const points: Point2D[] = []
  for (const e of elements) points.push(...pointsGeometrie(e.geometrie))
  if (contour) for (const [x, y] of contour) points.push({ x, y })
  return points
}
