import type { Graphics } from 'pixi.js'
import { useCallback } from 'react'

import type { ElementScenario, Geometrie } from '../api/client'
import { dessinerFlecheSolide, dessinerGeometrie, dessinerSprite } from './dessin'
import { pointReference, pointsAffichage } from './geometrieUtils'
import type { IconeRendu } from './iconRegistry'
import { type Camera, mondeVersEcran } from './projection'
import {
  epaisseurPente,
  flechesZonePentue,
  lireNombre,
  lireTexte,
  PENTE_DEFAUT,
  TYPE_PENTE_DEFAUT,
} from './topo'

interface Props {
  element: ElementScenario
  geometrie: Geometrie // géométrie effective (drag temporaire, ou capture en vue terrain)
  icone: IconeRendu
  camera: Camera
  selectionnee: boolean
  traitEsquisse: boolean
  reduitEnPoint: boolean
  avecSprite: boolean
}

export function ElementSprite({
  element,
  geometrie,
  icone,
  camera,
  selectionnee,
  traitEsquisse,
  reduitEnPoint,
  avecSprite,
}: Props) {
  const typeSlug = element.type_catalogue
  const attributs = element.attributs
  const draw = useCallback(
    (g: Graphics) => {
      g.clear()

      // Flèche de pente : trait remplacé par une flèche pleine dont l'épaisseur
      // encode la pente (le long de sa longueur = sens de la pente).
      if (typeSlug === 'fleche_pente' && geometrie.type === 'ligne' && !reduitEnPoint) {
        const pts = pointsAffichage(geometrie).map(([x, y]) => mondeVersEcran({ x, y }, camera))
        dessinerFlecheSolide(
          g,
          pts,
          icone.couleur,
          epaisseurPente(lireNombre(attributs, 'pente_pct', PENTE_DEFAUT)),
          selectionnee,
        )
        return
      }

      dessinerGeometrie(g, geometrie, icone, camera, {
        selectionnee,
        traitEsquisse,
        reduitEnPoint,
      })

      // Zone pentue : polygone arrondi + flèche(s) de gradient (cuvette / colline
      // / directionnelle), épaisseur ∝ pente.
      if (typeSlug === 'zone_pentue' && geometrie.type === 'polygone' && !reduitEnPoint) {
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

      if (avecSprite && !reduitEnPoint && geometrie.type !== 'point') {
        dessinerSprite(g, mondeVersEcran(pointReference(geometrie), camera), icone)
      }
    },
    [
      typeSlug,
      attributs,
      geometrie,
      icone,
      camera,
      selectionnee,
      traitEsquisse,
      reduitEnPoint,
      avecSprite,
    ],
  )
  return <pixiGraphics draw={draw} eventMode="none" />
}
