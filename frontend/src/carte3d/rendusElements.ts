// Rendus 3D des éléments du scénario, drapés sur le relief (projeté) : même
// lecture qu'en 2D (couleurs du catalogue, zones permacoles en dégradé, zones
// fonctionnelles en tireté, lignes à largeur réelle en ruban, esquisse en
// pointillé en vue terrain). Préparation pure ; l'affichage est dans
// ElementsDrapes.tsx, l'édition dans useInteractions3D.ts.

import type { ElementScenario, ReliefTerrain, TypeCatalogue } from '../api/client'
import { contourMonde, pointReference } from '../canvas/geometrieUtils'
import {
  assombrir,
  COULEUR_ZONE_FONCTIONNELLE,
  couleurZonePermacole,
} from '../canvas/iconRegistry'
import { conduitDeLEau, traceVersAval } from '../canvas/courant'
import type { Point2D } from '../canvas/projection'
import { ecartHachures, etiquetteContexte, iconeDElement, OMBRE_PORTEE } from '../utils/semiologie'
import { COULEUR_CONTOUR_SOL, couleurSol, etiquetteSol } from '../utils/sols'
import { demiLargeurCellules } from '../canvas/ruban'
import { draperRuban, draperSurface } from './drapage'
import {
  agrandissement,
  altitudeLocale,
  draperPolyligne,
  grilleVersLocalScene,
  grilleVersScene,
  pasDrapage,
  type PointScene,
  type RepereScene,
} from './relief'

export type Tuple3 = [number, number, number]

interface RenduBase {
  id: number
}

export interface RenduSurface extends RenduBase {
  genre: 'surface'
  positions: Float32Array // triangles non indexés
  couleur: number | string
  opacite: number
  contour: Tuple3[]
  trous?: Tuple3[][] // contours des trous d'une zone
  couleurContour: number
  pointille: boolean
  // Trame d'une contrainte (territoire) : bandes au sol, en mètres.
  trame?: { angle: number; ecart: number; croisee: boolean }
  ordre: number // empilement : zones (0) < surfaces (1) < rubans (2)
}

export interface RenduLigne extends RenduBase {
  genre: 'ligne'
  points: Tuple3[]
  couleur: number
  pointille: boolean
  largeurPx: number
  // Pointe de flèche (flèche de pente) : deux segments au bout.
  pointe?: Tuple3[][]
}

export interface RenduPoint extends RenduBase {
  genre: 'point'
  sol: PointScene
  tete: PointScene
  couleur: number
}

// Courant d'une ligne d'eau : tracé de l'amont vers l'aval, en mètres dans le
// repère local (x = est, y = nord).
export interface RenduCourant extends RenduBase {
  genre: 'courant'
  trace: Point2D[]
  demiLargeurM: number | null // ouvrage à largeur réelle
}

export type RenduElement = RenduSurface | RenduLigne | RenduPoint | RenduCourant

export interface Libelle {
  id: number
  texte: string
  position: Tuple3
  zone: boolean
  // Distingue les libellés d'un même élément (repères d'une baissière).
  cle?: string
}

// Hauteur (m) de la pastille d'un élément ponctuel au-dessus du sol.
const HAUTEUR_POINT_M = 0.6
const LONGUEUR_POINTE_M = 0.6
// Écart des hachures du plan (px) reporté au sol.
const METRES_PAR_PX_TRAME = 0.12

const tuples = (pts: PointScene[]): Tuple3[] => pts.map((p) => [p.x, p.y, p.z])

export function pointe(points: Tuple3[], longueur = LONGUEUR_POINTE_M): Tuple3[][] {
  if (points.length < 2) return []
  const [x1, y1, z1] = points[points.length - 1]
  const [x0, , z0] = points[points.length - 2]
  const angle = Math.atan2(z1 - z0, x1 - x0)
  return [-0.45, 0.45].map((d) => [
    [x1 - longueur * Math.cos(angle + d), y1, z1 - longueur * Math.sin(angle + d)],
    [x1, y1, z1],
  ])
}

export function construireRendus(
  elements: ElementScenario[],
  typesParSlug: Map<string, TypeCatalogue>,
  relief: ReliefTerrain | null,
  rs: RepereScene,
  vueTerrain: boolean,
): { rendus: RenduElement[]; libelles: Libelle[] } {
  const rendus: RenduElement[] = []
  const facteur = agrandissement(rs)
  const pas = pasDrapage(relief)
  const libelles: Libelle[] = []
  for (const element of elements) {
    if (!element.visible) continue
    const type = typesParSlug.get(element.type_catalogue)
    const icone = iconeDElement(type, element.attributs)
    // Vue terrain : capture relevée si disponible, sinon esquisse en pointillé (spec 12.5).
    const capture = vueTerrain ? element.derniere_capture?.geometrie : undefined
    const geometrie = capture ?? element.geometrie
    const esquisse = vueTerrain && !capture
    const contour = contourMonde(geometrie)

    if (geometrie.type === 'point' || contour.length < 2) {
      const p = contour[0] ?? pointReference(geometrie)
      rendus.push({
        genre: 'point',
        id: element.id,
        sol: grilleVersScene(p, relief, rs, 0),
        tete: grilleVersScene(p, relief, rs, HAUTEUR_POINT_M * facteur),
        couleur: icone.couleur,
      })
      continue
    }

    if (geometrie.type === 'ligne') {
      const tuplesPts = contour.map((p) => [p.x, p.y] as [number, number])
      const demiLargeur = demiLargeurCellules(element.attributs, rs.repere.taille_cellule_m)
      const trace = tuples(draperPolyligne(contour, relief, rs, false, pas, 0.06 * facteur))
      if (demiLargeur) {
        rendus.push({
          genre: 'surface',
          id: element.id,
          positions: draperRuban(tuplesPts, demiLargeur, relief, rs, 0.05),
          couleur: icone.couleur,
          opacite: esquisse || icone.pointille ? 0.3 : 0.6,
          contour: [],
          couleurContour: icone.couleurContour,
          pointille: esquisse,
          ordre: 2,
        })
      }
      // Axe de la ligne (fin au-dessus d'un ruban, trait plein sinon).
      rendus.push({
        genre: 'ligne',
        id: element.id,
        points: trace,
        couleur: demiLargeur ? icone.couleurContour : icone.couleur,
        pointille: esquisse || icone.pointille,
        largeurPx: demiLargeur ? 1 : (icone.epaisseur ?? 2.5),
        pointe: element.type_catalogue === 'fleche_pente' ? pointe(trace, LONGUEUR_POINTE_M * facteur) : undefined,
      })
      const versAval = conduitDeLEau(type)
        ? traceVersAval(
            contour,
            element.type_catalogue,
            relief && ((p) => altitudeLocale(relief, grilleVersLocalScene(p, rs))),
            element.attributs?.trop_plein,
          )
        : null
      if (versAval) {
        rendus.push({
          genre: 'courant',
          id: element.id,
          trace: versAval.map((p) => {
            const local = grilleVersLocalScene(p, rs)
            return { x: local.est, y: local.nord }
          }),
          demiLargeurM: demiLargeur && demiLargeur * rs.repere.taille_cellule_m,
        })
      }
      const altitude = element.attributs?.altitude
      if (element.type_catalogue === 'ligne_niveau' && typeof altitude === 'number') {
        const milieu = trace[Math.floor(trace.length / 2)]
        libelles.push({ id: element.id, texte: `${altitude.toLocaleString('fr-FR')} m`, position: milieu, zone: false })
      }
      continue
    }

    // Surfaces : zones (dégradé permacole / fonctionnelles), autres éléments.
    const natureZone = type?.est_zone ?? null
    const numero = element.attributs?.numero_zone != null ? Number(element.attributs.numero_zone) : null
    let couleur: number | string = element.couleur ?? icone.couleur
    let couleurContour = icone.couleurContour
    let opacite = esquisse ? 0.3 : 0.55
    let pointille = esquisse
    if (natureZone === 'fonctionnelle') {
      couleur = COULEUR_ZONE_FONCTIONNELLE
      couleurContour = COULEUR_ZONE_FONCTIONNELLE
      opacite = 0.28
      pointille = true
    } else if (natureZone === 'sol') {
      couleur = couleurSol(element.attributs)
      couleurContour = COULEUR_CONTOUR_SOL
      opacite = 0.5
      pointille = true
    } else if (natureZone === 'terrain' || natureZone === 'pole') {
      opacite = natureZone === 'terrain' ? 0.5 : 0.35
    } else if (natureZone === 'secteur') {
      opacite = 0.6
      pointille = true
    } else if (natureZone) {
      couleur = couleurZonePermacole(numero)
      couleurContour = assombrir(couleurZonePermacole(numero))
      opacite = numero != null && numero >= 6 ? 0.16 : 0.4
    }
    const trous = (geometrie.type === 'polygone' && geometrie.trous ? geometrie.trous : []).map((trou) =>
      trou.map(([x, y]) => ({ x, y })),
    )
    const cerner = (points: Point2D[]) => tuples(draperPolyligne(points, relief, rs, true, pas, (natureZone ? 0.04 : 0.06) * facteur))
    rendus.push({
      genre: 'surface',
      id: element.id,
      positions: draperSurface(contour, relief, rs, (natureZone ? 0.02 : 0.035) * facteur, pas, trous),
      couleur,
      opacite,
      contour: cerner(contour),
      trous: trous.map(cerner),
      couleurContour,
      pointille,
      trame: icone.trame && {
        angle: icone.angle ?? 45,
        ecart: ecartHachures(element.attributs) * METRES_PAR_PX_TRAME * facteur,
        croisee: icone.trame === 'croisees',
      },
      ordre: natureZone && natureZone !== 'secteur' ? 0 : 1,
    })
    if (['terrain', 'pole', 'secteur'].includes(natureZone ?? '') && element.type_catalogue !== OMBRE_PORTEE) {
      const c = grilleVersScene(pointReference(geometrie), relief, rs, 0.3 * facteur)
      const texte = natureZone === 'terrain' ? (element.nom ?? '') : etiquetteContexte(element, type)
      libelles.push({ id: element.id, texte, position: [c.x, c.y, c.z], zone: natureZone !== 'secteur' })
    }
    if (natureZone === 'sol' || (natureZone === 'permacole' && numero != null)) {
      const c = grilleVersScene(pointReference(geometrie), relief, rs, 0.3)
      libelles.push({
        id: element.id,
        texte: natureZone === 'sol' ? etiquetteSol(element) : `Z${numero?.toLocaleString('fr-FR')}`,
        position: [c.x, c.y, c.z],
        zone: true,
      })
    }
  }
  return { rendus, libelles }
}
