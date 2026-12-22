// Pose d'un élément au clic, outil armé depuis le catalogue (paradigme sans
// mode, spec 12.1) : un clic pour un point, centre + rayon pour un
// cercle/ellipse, deux coins pour un rectangle, points successifs pour un
// polygone/une ligne (terminé par Entrée, Ctrl+clic ou fermeture sur le 1er point).

import { type RefObject, useCallback } from 'react'

import type { ElementCreate, ElementScenario, TypeCatalogue } from '../api/client'
import { useUIStore } from '../state/uiStore'
import { arrondir, distance } from './geometrieUtils'
import { cercleOuEllipse, geometrieTraceTerminee, RAYON_MIN_POSE, rectangle } from './poseGeometrie'
import type { Point2D } from './projection'
import { accrocher } from './snapping'

// Distance (cellules) sous laquelle un clic près du 1er point ferme le polygone.
const DISTANCE_FERMETURE = 0.5
// De loin, une demi-cellule ne fait plus que quelques pixels : distance à l'écran.
const DISTANCE_FERMETURE_PX = 10

interface Options {
  typesParSlug: Map<string, TypeCatalogue>
  contoursZonesPermacoles: [number, number][][]
  altRef: RefObject<boolean>
  creer: (data: ElementCreate) => Promise<ElementScenario>
  // Monde → écran, dans la vue courante.
  projeter: (p: Point2D) => Point2D
}

export function usePose({ typesParSlug, contoursZonesPermacoles, altRef, creer, projeter }: Options) {
  const outilArme = useUIStore((s) => s.outilArme)
  const traceEnCours = useUIStore((s) => s.traceEnCours)
  const ajouterPointTrace = useUIStore((s) => s.ajouterPointTrace)
  const desarmerOutil = useUIStore((s) => s.desarmerOutil)

  // Termine un tracé multi-points (polygone, ligne) et désarme l'outil.
  const terminerTrace = useCallback(() => {
    const { outilArme: outil, traceEnCours: trace } = useUIStore.getState()
    if (!outil) return
    const geometrie = geometrieTraceTerminee(outil, trace)
    if (geometrie) {
      void creer({ type_catalogue: outil.type, primitive_geometrique: outil.primitive, geometrie })
    }
    useUIStore.getState().desarmerOutil()
  }, [creer])

  // Clic de pose en `mondeBrut` ; `terminer` (Ctrl+clic) pose ce dernier point
  // puis termine le tracé.
  const poserClic = (mondeBrut: Point2D, terminer = false) => {
    if (!outilArme) return
    // Accrochage grille + contours de zones, dérogation via Alt (spec 12.4).
    const monde = accrocher(mondeBrut, contoursZonesPermacoles, altRef.current)
    const point: [number, number] = [arrondir(monde.x), arrondir(monde.y)]
    const base = { type_catalogue: outilArme.type, primitive_geometrique: outilArme.primitive }
    switch (outilArme.primitive) {
      case 'point':
        void creer({ ...base, geometrie: { type: 'point', x: point[0], y: point[1] } })
        desarmerOutil()
        return
      case 'cercle':
      case 'ellipse': {
        if (traceEnCours.length === 0) {
          ajouterPointTrace(point)
          return
        }
        const [cx, cy] = traceEnCours[0]
        if (Math.hypot(monde.x - cx, monde.y - cy) > RAYON_MIN_POSE) {
          void creer({ ...base, geometrie: cercleOuEllipse(outilArme.primitive, traceEnCours[0], monde, true) })
          desarmerOutil()
        }
        return
      }
      case 'polygone': {
        if (typesParSlug.get(outilArme.type)?.pose_rectangulaire) {
          if (traceEnCours.length === 0) {
            ajouterPointTrace(point)
          } else {
            void creer({ ...base, geometrie: rectangle(traceEnCours[0], monde, point) })
            desarmerOutil()
          }
          return
        }
        const [premier] = traceEnCours.map(([x, y]) => ({ x, y }))
        if (
          traceEnCours.length >= 3 &&
          (distance(premier, monde) < DISTANCE_FERMETURE ||
            distance(projeter(premier), projeter(mondeBrut)) < DISTANCE_FERMETURE_PX)
        ) {
          terminerTrace()
        } else {
          ajouterPointTrace(point)
          if (terminer) terminerTrace()
        }
        return
      }
      case 'ligne':
        ajouterPointTrace(point)
        if (terminer) terminerTrace()
        return
    }
  }

  return { outilArme, traceEnCours, poserClic, terminerTrace }
}
