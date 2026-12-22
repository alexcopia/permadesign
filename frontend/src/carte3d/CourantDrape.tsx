import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, PerspectiveCamera, Vector3 } from 'three'

import type { ReliefTerrain } from '../api/client'
import { COULEUR_COURANT, PAS_PX, phaseCourant, sonder, tailleTriangle, trianglesCourant } from '../canvas/courant'
import type { Point2D } from '../canvas/projection'
import { useUIStore } from '../state/uiStore'
import { altitudeLocale, localVersScene, type RepereScene } from './relief'
import type { RenduCourant } from './rendusElements'

const TRIANGLES_MAX = 600
// Au-dessus du trait de la ligne (0,06 m).
const DECALAGE_M = 0.08
// Portée du courant autour de la caméra, en distances à la partie visible la plus
// proche de la ligne : plus loin, les triangles seraient trop petits pour être vus.
const PORTEE = 5
// Repères le long de la ligne, pour trouver cette partie visible.
const ESPACEMENT_REPERES_M = 1
const REPERES_MAX = 500

// Courant animé d'une ligne d'eau, posé sur le relief. Taille constante à l'écran
// là où la ligne est le plus près de la caméra ; le pas double ou se divise par deux avec le zoom, pour
// que les triangles ne glissent pas quand la caméra avance.
export function CourantDrape({
  rendu,
  relief,
  rs,
}: {
  rendu: RenduCourant
  relief: ReliefTerrain | null
  rs: RepereScene
}) {
  const geometrie = useMemo(() => {
    const g = new BufferGeometry()
    g.setAttribute(
      'position',
      new BufferAttribute(new Float32Array(TRIANGLES_MAX * 9), 3).setUsage(DynamicDrawUsage),
    )
    g.setDrawRange(0, 0)
    return g
  }, [])
  useEffect(() => () => geometrie.dispose(), [geometrie])
  const enScene = useMemo(
    () => (p: Point2D) => {
      const local = { est: p.x, nord: p.y }
      return localVersScene(local, relief ? altitudeLocale(relief, local) : rs.altitudeReference, rs)
    },
    [relief, rs],
  )
  const reperes = useMemo(() => {
    const { trace } = rendu
    const longueur = trace.reduce((l, p, i) => (i ? l + Math.hypot(p.x - trace[i - 1].x, p.y - trace[i - 1].y) : 0), 0)
    const nb = Math.min(Math.max(Math.ceil(longueur / ESPACEMENT_REPERES_M) + 1, 2), REPERES_MAX)
    return sonder(trace, nb).map((p) => new Vector3().copy(enScene(p)))
  }, [rendu, enScene])
  const ecran = useMemo(() => new Vector3(), [])

  useFrame(({ camera, size }) => {
    if (!(camera instanceof PerspectiveCamera)) return
    let distance = Infinity
    for (const p of reperes) {
      ecran.copy(p).project(camera)
      if (Math.abs(ecran.x) > 1 || Math.abs(ecran.y) > 1 || Math.abs(ecran.z) > 1) continue
      distance = Math.min(distance, camera.position.distanceTo(p))
    }
    if (distance === Infinity) {
      geometrie.setDrawRange(0, 0)
      return
    }
    const pxParM = size.height / (2 * distance * Math.tan((camera.fov * Math.PI) / 360))
    const { demiLargeur, longueur } = tailleTriangle(rendu.demiLargeurM && rendu.demiLargeurM * pxParM)
    const portee = PORTEE * distance
    const triangles = trianglesCourant(
      rendu.trace,
      {
        pas: 2 ** Math.round(Math.log2(PAS_PX / pxParM)),
        phase: phaseCourant(performance.now(), useUIStore.getState().animations),
        demiLargeur: demiLargeur / pxParM,
        longueur: longueur / pxParM,
      },
      // Repère local (est, nord) ; Z de scène = −nord.
      {
        minX: camera.position.x - portee,
        maxX: camera.position.x + portee,
        minY: -camera.position.z - portee,
        maxY: -camera.position.z + portee,
      },
      TRIANGLES_MAX,
    )
    const position = geometrie.getAttribute('position') as BufferAttribute
    triangles.flat().forEach((p, i) => {
      const s = enScene(p)
      position.setXYZ(i, s.x, s.y + DECALAGE_M, s.z)
    })
    position.needsUpdate = true
    geometrie.setDrawRange(0, triangles.length * 3)
  })

  return (
    <mesh geometry={geometrie} renderOrder={4} frustumCulled={false}>
      <meshBasicMaterial
        color={COULEUR_COURANT}
        transparent
        depthWrite={false}
        side={DoubleSide}
        polygonOffset
        polygonOffsetFactor={-4}
        polygonOffsetUnits={-12}
      />
    </mesh>
  )
}
