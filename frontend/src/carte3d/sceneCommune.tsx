// Briques communes aux scènes 3D (carte du scénario, limites du terrain) :
// canvas + caméra, sol (relief ou plat), cadrage, sélecteur d'exagération,
// légende du relief.

import { CameraControls, CameraControlsImpl } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import { type ReactNode, type RefObject, useEffect, useMemo } from 'react'
import type { Mesh } from 'three'

import type { ReliefTerrain, Terrain } from '../api/client'
import { COULEUR_FOND } from '../canvas/iconRegistry'
import type { Point2D } from '../canvas/projection'
import { useUIStore } from '../state/uiStore'
import { grilleVersLocal } from '../utils/geo'
import { creerMateriauSol } from './materiauSol'
import { maillagePlat, maillageRelief, type RepereScene } from './relief'

// Inclinaison par défaut de la caméra (angle depuis la verticale).
export const INCLINAISON_DEFAUT = 0.85
export const ACTION = CameraControlsImpl.ACTION
// Marge d'emprise du sol plat affiché sans relief importé.
const MARGE_SOL_PLAT_M = 20

export interface TailleCanvas {
  largeur: number
  hauteur: number
}

// Canvas Three + navigation : glisser = déplacer, molette = zoom vers le
// curseur, clic molette ou Maj+glisser = rotation / inclinaison.
export function CanvasCarte({
  controlsRef,
  onTaille,
  children,
}: {
  controlsRef: RefObject<CameraControls | null>
  onTaille: (t: TailleCanvas) => void
  children: ReactNode
}) {
  // Maj enfoncée : le glisser gauche fait pivoter la vue (comme en 2D).
  useEffect(() => {
    const maj = (e: KeyboardEvent) => {
      const c = controlsRef.current
      if (c) c.mouseButtons.left = e.shiftKey ? ACTION.ROTATE : ACTION.SCREEN_PAN
    }
    window.addEventListener('keydown', maj)
    window.addEventListener('keyup', maj)
    return () => {
      window.removeEventListener('keydown', maj)
      window.removeEventListener('keyup', maj)
    }
  }, [controlsRef])

  return (
    <Canvas
      flat
      linear
      camera={{ fov: 40, near: 0.1, far: 10000, position: [0, 40, 40] }}
      onContextMenu={(e) => e.preventDefault()}
      onMouseDown={(e) => e.button === 1 && e.preventDefault()}
    >
      <color attach="background" args={[COULEUR_FOND]} />
      <SuiviTaille onTaille={onTaille} />
      <CameraControls
        ref={controlsRef}
        makeDefault
        dollyToCursor
        minDistance={2}
        maxDistance={3000}
        maxPolarAngle={Math.PI / 2 - 0.08}
        smoothTime={0.15}
        mouseButtons={{
          left: ACTION.SCREEN_PAN,
          middle: ACTION.ROTATE,
          right: ACTION.NONE,
          wheel: ACTION.DOLLY,
        }}
      />
      {children}
    </Canvas>
  )
}

// Remonte la taille du canvas (le cadrage dépend du rapport largeur/hauteur).
function SuiviTaille({ onTaille }: { onTaille: (t: TailleCanvas) => void }) {
  const { width, height } = useThree((s) => s.size)
  useEffect(() => onTaille({ largeur: width, hauteur: height }), [width, height, onTaille])
  return null
}

// Sol : maillage du relief, ou sol plat autour de `sommets` sans relief.
// `masque(p)` : 1 dans la parcelle (claire, grille), 0 dehors.
export function SolRelief({
  terrain,
  relief,
  rs,
  sommets,
  masque,
  grille = true,
  meshRef,
  deltas,
  deblaiRemblai = false,
}: {
  terrain: Terrain
  relief: ReliefTerrain | null
  rs: RepereScene
  sommets: Point2D[]
  masque?: (p: Point2D) => number
  grille?: boolean
  meshRef?: RefObject<Mesh | null>
  deltas?: Float32Array // Δz du modelé par nœud du MNT (teinte)
  deblaiRemblai?: boolean
}) {
  const geometrie = useMemo(() => {
    if (relief) return maillageRelief(relief, rs, masque, undefined, deltas)
    const locaux = sommets.map((p) => grilleVersLocal(p, rs.repere))
    return maillagePlat(
      {
        estMin: Math.min(...locaux.map((p) => p.est)) - MARGE_SOL_PLAT_M,
        estMax: Math.max(...locaux.map((p) => p.est)) + MARGE_SOL_PLAT_M,
        nordMin: Math.min(...locaux.map((p) => p.nord)) - MARGE_SOL_PLAT_M,
        nordMax: Math.max(...locaux.map((p) => p.nord)) + MARGE_SOL_PLAT_M,
      },
      rs,
      masque,
      0.5,
    )
    // Les sommets ne comptent que pour le sol plat : recalcul sur leur contenu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [relief, rs, masque, deltas, relief ? null : JSON.stringify(sommets)])
  useEffect(() => () => geometrie.dispose(), [geometrie])

  const materiau = useMemo(
    () =>
      creerMateriauSol({
        tailleCellule: terrain.taille_cellule_m,
        rotationDeg: terrain.rotation_deg,
        altitudeReference: rs.altitudeReference,
        exageration: rs.exageration,
        pasIsolignes: relief ? 1 : 0,
        grille,
        deblaiRemblai: deblaiRemblai && !!deltas,
      }),
    [terrain.taille_cellule_m, terrain.rotation_deg, rs, relief, grille, deblaiRemblai, deltas],
  )
  useEffect(() => () => materiau.dispose(), [materiau])

  return <mesh ref={meshRef} geometry={geometrie} material={materiau} />
}

export function SelecteurExageration() {
  const exageration = useUIStore((s) => s.exagerationRelief)
  const setExageration = useUIStore((s) => s.setExagerationRelief)
  return (
    <select
      className="canvas-hud-btn"
      value={exageration}
      onChange={(e) => setExageration(Number(e.target.value))}
      title="Exagération verticale du relief"
    >
      {[1, 2, 3, 5].map((f) => (
        <option key={f} value={f}>
          Relief ×{f}
        </option>
      ))}
    </select>
  )
}

const LIBELLE_SOURCE: Record<string, string> = {
  lidar_hd: 'IGN LiDAR HD (50 cm)',
  rge_alti: 'IGN RGE ALTI (1 m)',
  mixte: 'IGN LiDAR HD + RGE ALTI',
  mock: 'relief simulé',
}

export function LegendeRelief({ relief }: { relief: ReliefTerrain }) {
  const { mnt } = relief
  return (
    <div className="carte3d-legende">
      Altitudes {mnt.alt_min.toFixed(1)} – {mnt.alt_max.toFixed(1)} m · isolignes 1 m ·{' '}
      {LIBELLE_SOURCE[mnt.source] ?? mnt.source}
    </div>
  )
}
