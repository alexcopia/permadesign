import type { Graphics } from 'pixi.js'
import { useCallback } from 'react'

import type { ElementScenario, Geometrie } from '../api/client'
import { dessinerElement, dessinerSprite } from './dessin'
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
  // Incrémenté quand une texture finit de se charger, pour forcer le redessin.
  versionTextures?: number
  tailleCelluleM?: number // lignes à largeur réelle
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
  versionTextures,
  tailleCelluleM,
}: Props) {
  const draw = useCallback(
    (g: Graphics) => {
      g.clear()
      dessinerElement(g, element, geometrie, icone, camera, {
        selectionnee,
        traitEsquisse,
        reduitEnPoint,
        tailleCelluleM,
      })
      if (avecSprite && !reduitEnPoint && geometrie.type !== 'point') {
        dessinerSprite(g, mondeVersEcran(pointReference(geometrie), camera), icone)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      element,
      geometrie,
      icone,
      camera,
      selectionnee,
      traitEsquisse,
      reduitEnPoint,
      avecSprite,
      versionTextures,
      tailleCelluleM,
    ],
  )
  return <pixiGraphics draw={draw} eventMode="none" />
}
