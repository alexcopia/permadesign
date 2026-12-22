import { useTick } from '@pixi/react'
import type { Graphics } from 'pixi.js'
import { type RefObject, useCallback, useMemo, useRef } from 'react'

import type { ElementScenario, Geometrie } from '../api/client'
import { useUIStore } from '../state/uiStore'
import {
  COULEUR_COURANT,
  PAS_PX,
  phaseCourant,
  tailleTriangle,
  traceVersAval,
  trianglesCourant,
} from './courant'
import { contourMonde } from './geometrieUtils'
import { type Camera, mondeVersEcran, type Point2D } from './projection'
import { demiLargeurCellules } from './ruban'

const MARGE_PX = 20

// Courant animé d'une ligne d'eau, redessiné à chaque image par le ticker Pixi
// (sans rendu React).
export function CourantEau({
  element,
  geometrie,
  altitude,
  camera,
  tailleCelluleM,
  wrapperRef,
}: {
  element: ElementScenario
  geometrie: Geometrie
  altitude: ((p: Point2D) => number) | null
  camera: Camera
  tailleCelluleM: number
  wrapperRef: RefObject<HTMLDivElement | null>
}) {
  const ref = useRef<Graphics>(null)
  const animations = useUIStore((s) => s.animations)
  const tropPlein = element.attributs?.trop_plein
  const versAval = useMemo(
    () => traceVersAval(contourMonde(geometrie), element.type_catalogue, altitude, tropPlein),
    [geometrie, element.type_catalogue, altitude, tropPlein],
  )
  const trace = useMemo(() => versAval?.map((p) => mondeVersEcran(p, camera)), [versAval, camera])
  const taille = useMemo(() => {
    const demiRuban = demiLargeurCellules(element.attributs, tailleCelluleM)
    const o = mondeVersEcran({ x: 0, y: 0 }, camera)
    const u = mondeVersEcran({ x: 1, y: 0 }, camera)
    return tailleTriangle(demiRuban && demiRuban * Math.hypot(u.x - o.x, u.y - o.y))
  }, [element.attributs, tailleCelluleM, camera])

  const draw = useCallback(
    (g: Graphics) => {
      g.clear()
      const w = wrapperRef.current
      if (!trace || !w) return
      const triangles = trianglesCourant(
        trace,
        { pas: PAS_PX, phase: phaseCourant(performance.now(), animations), ...taille },
        { minX: -MARGE_PX, minY: -MARGE_PX, maxX: w.clientWidth + MARGE_PX, maxY: w.clientHeight + MARGE_PX },
      )
      if (!triangles.length) return
      for (const t of triangles) g.poly(t)
      g.fill(COULEUR_COURANT)
    },
    [trace, taille, wrapperRef, animations],
  )
  const redessiner = useCallback(() => {
    if (ref.current) draw(ref.current)
  }, [draw])
  useTick({ callback: redessiner, isEnabled: animations })
  return <pixiGraphics ref={ref} draw={draw} eventMode="none" />
}
