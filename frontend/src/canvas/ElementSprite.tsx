import type { Graphics } from 'pixi.js'
import { useCallback } from 'react'

import type { ElementScenario, Geometrie } from '../api/client'
import { dessinerGeometrie } from './dessin'
import { ICONES } from './iconRegistry'
import type { Camera } from './projection'

interface Props {
  element: ElementScenario
  // Géométrie effective : celle du serveur, ou la version temporaire pendant un drag.
  geometrie: Geometrie
  camera: Camera
  selectionnee: boolean
}

export function ElementSprite({ element, geometrie, camera, selectionnee }: Props) {
  const draw = useCallback(
    (g: Graphics) => {
      g.clear()
      dessinerGeometrie(g, geometrie, ICONES[element.type_catalogue], camera, selectionnee)
    },
    [element.type_catalogue, geometrie, camera, selectionnee],
  )
  return <pixiGraphics draw={draw} eventMode="none" />
}
