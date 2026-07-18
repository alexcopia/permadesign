import type { Graphics } from 'pixi.js'
import { useCallback } from 'react'

import type { ElementScenario, Geometrie } from '../api/client'
import { dessinerGeometrie, dessinerSprite } from './dessin'
import { pointReference } from './geometrieUtils'
import type { IconeRendu } from './iconRegistry'
import { type Camera, mondeVersEcran } from './projection'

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
  const draw = useCallback(
    (g: Graphics) => {
      g.clear()
      dessinerGeometrie(g, geometrie, icone, camera, {
        selectionnee,
        traitEsquisse,
        reduitEnPoint,
      })
      if (avecSprite && !reduitEnPoint && geometrie.type !== 'point') {
        dessinerSprite(g, mondeVersEcran(pointReference(geometrie), camera), icone)
      }
    },
    [geometrie, icone, camera, selectionnee, traitEsquisse, reduitEnPoint, avecSprite],
  )
  void element
  return <pixiGraphics draw={draw} eventMode="none" />
}
