import { CameraControls, CameraControlsImpl, Line } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Box3, type BufferGeometry, Sphere, Vector3 } from 'three'

import type { Catalogue, ReliefTerrain, ScenarioDetail, Terrain } from '../api/client'
import { useImporterRelief, useRelief, useTerrain } from '../api/hooks'
import { calculerEmprise, contourParcelle, sommetsSol } from '../canvas/emprise'
import { contourMonde } from '../canvas/geometrieUtils'
import { pointDansPolygone } from '../canvas/hitTest'
import { COULEUR_CONTOUR_ZONE, COULEUR_FOND, iconeDuType } from '../canvas/iconRegistry'
import type { Point2D } from '../canvas/projection'
import { useUIStore } from '../state/uiStore'
import { grilleVersLocal } from '../utils/geo'
import { BasculeMoteur } from './BasculeMoteur'
import { creerMateriauSol } from './materiauSol'
import {
  altitudeGrille,
  draperPolyligne,
  grilleVersScene,
  maillagePlat,
  maillageRelief,
  type PointScene,
  type RepereScene,
} from './relief'

// Inclinaison par défaut de la caméra (angle depuis la verticale) et marge
// d'emprise du sol plat affiché sans relief importé.
const INCLINAISON_DEFAUT = 0.85
const MARGE_SOL_PLAT_M = 20
const ACTION = CameraControlsImpl.ACTION

interface Props {
  scenario: ScenarioDetail
  catalogue: Catalogue
}

// Carte 3D (branche carte-3d, jalon J2) : relief réel du terrain (MNT IGN),
// grille de conception drapée, parcelle et contours des éléments drapés.
// Navigation : glisser = déplacer, molette = zoom vers le curseur, clic molette
// ou Maj+glisser = rotation / inclinaison. Édition : jalon J4 (moteur 2D).
export function Carte3D({ scenario, catalogue }: Props) {
  const { data: terrain } = useTerrain(scenario.terrain_id)
  const { data: relief, isLoading } = useRelief(scenario.terrain_id)
  const importer = useImporterRelief(scenario.terrain_id)
  const exageration = useUIStore((s) => s.exagerationRelief)
  const controlsRef = useRef<CameraControls>(null)
  const [plan, setPlan] = useState(false)

  const [tailleCanvas, setTailleCanvas] = useState({ largeur: 0, hauteur: 0 })

  // Altitude de référence (Y = 0) : celle du centre de la parcelle, qui reste
  // ainsi en place quand l'exagération verticale change.
  const rs: RepereScene | null = useMemo(() => {
    if (!terrain) return null
    const e = calculerEmprise(contourParcelle(terrain.contour))
    const centre = { x: (e.minX + e.maxX) / 2, y: (e.minY + e.maxY) / 2 }
    return {
      repere: terrain,
      altitudeReference: relief ? altitudeGrille(relief, terrain, centre)! : 0,
      exageration,
    }
  }, [terrain, relief, exageration])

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
  }, [])

  const cadrer = (transition: boolean) => {
    const c = controlsRef.current
    if (!c || !terrain || !rs) return
    const sommets = sommetsSol(contourParcelle(terrain.contour), calculerEmprise(contourParcelle(terrain.contour)))
    const boite = new Box3()
    for (const [x, y] of sommets) {
      const s = grilleVersScene({ x, y }, relief, rs)
      boite.expandByPoint(new Vector3(s.x, s.y, s.z))
    }
    // fitToSphere conserve l'azimut et l'inclinaison (fitToBox les aligne sur
    // les faces de la boîte, d'où une vue rasante).
    const sphere = boite.getBoundingSphere(new Sphere())
    sphere.radius *= 1.1
    void c.fitToSphere(sphere, transition)
  }

  // Cadrage initial (une fois le canvas dimensionné) : nord en haut, vue
  // inclinée sur la parcelle.
  const cadre = useRef<string | null>(null)
  useEffect(() => {
    const pret = terrain && !isLoading && tailleCanvas.largeur > 0
    const cle = pret ? `${terrain.id}:${relief ? 'relief' : 'plat'}` : null
    if (!cle || cadre.current === cle || !controlsRef.current) return
    cadre.current = cle
    void controlsRef.current.rotateTo(0, INCLINAISON_DEFAUT, false)
    cadrer(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terrain, relief, isLoading, tailleCanvas])

  const basculerPlan = () => {
    const c = controlsRef.current
    if (!c) return
    void c.rotatePolarTo(plan ? INCLINAISON_DEFAUT : 0, true)
    setPlan(!plan)
  }

  return (
    <div className="canvas-wrapper carte3d">
      <Canvas
        flat
        linear
        camera={{ fov: 40, near: 0.1, far: 10000, position: [0, 40, 40] }}
        onContextMenu={(e) => e.preventDefault()}
        onMouseDown={(e) => e.button === 1 && e.preventDefault()}
      >
        <color attach="background" args={[COULEUR_FOND]} />
        <SuiviTaille onTaille={setTailleCanvas} />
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
        {terrain && rs && (
          <>
            <Sol terrain={terrain} relief={relief ?? null} rs={rs} />
            <Elements scenario={scenario} catalogue={catalogue} relief={relief ?? null} rs={rs} />
          </>
        )}
      </Canvas>

      <div className="canvas-outils-vue">
        <BasculeMoteur />
        <button type="button" className="canvas-hud-btn" onClick={basculerPlan} aria-pressed={plan}>
          {plan ? '⬔ Perspective' : '▦ Plan'}
        </button>
        <button type="button" className="canvas-hud-btn" onClick={() => cadrer(true)} title="Cadrer sur le terrain">
          ⤢ Ajuster
        </button>
        <SelecteurExageration />
      </div>

      {relief && <LegendeRelief relief={relief} />}
      {!isLoading && !relief && (
        <div className="canvas-bandeau interactif">
          Relief non importé{' '}
          <button
            type="button"
            className="canvas-hud-btn"
            disabled={importer.isPending}
            onClick={() => importer.mutate()}
          >
            {importer.isPending ? 'Import…' : 'Importer le relief (IGN)'}
          </button>
          {importer.error && <span className="erreur"> {importer.error.message}</span>}
        </div>
      )}
    </div>
  )
}

// Remonte la taille du canvas (le cadrage dépend du rapport largeur/hauteur).
function SuiviTaille({ onTaille }: { onTaille: (t: { largeur: number; hauteur: number }) => void }) {
  const { width, height } = useThree((s) => s.size)
  useEffect(() => onTaille({ largeur: width, hauteur: height }), [width, height, onTaille])
  return null
}

function SelecteurExageration() {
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

function LegendeRelief({ relief }: { relief: ReliefTerrain }) {
  const { mnt } = relief
  return (
    <div className="carte3d-legende">
      Altitudes {mnt.alt_min.toFixed(1)} – {mnt.alt_max.toFixed(1)} m · isolignes 1 m ·{' '}
      {LIBELLE_SOURCE[mnt.source] ?? mnt.source}
    </div>
  )
}

// --- Sol : relief (ou plat), parcelle -----------------------------------------

function Sol({ terrain, relief, rs }: { terrain: Terrain; relief: ReliefTerrain | null; rs: RepereScene }) {
  const contour = contourParcelle(terrain.contour)
  const emprise = calculerEmprise(contour)
  const sommets = sommetsSol(contour, emprise)

  const geometrie: BufferGeometry = useMemo(() => {
    const masque = (g: Point2D) => (pointDansPolygone(g, sommets) ? 1 : 0)
    if (relief) return maillageRelief(relief, rs, masque)
    const locaux = sommets.map(([x, y]) => grilleVersLocal({ x, y }, rs.repere))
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [relief, rs, terrain.contour])
  useEffect(() => () => geometrie.dispose(), [geometrie])

  const materiau = useMemo(
    () =>
      creerMateriauSol({
        tailleCellule: terrain.taille_cellule_m,
        rotationDeg: terrain.rotation_deg,
        altitudeReference: rs.altitudeReference,
        exageration: rs.exageration,
        pasIsolignes: relief ? 1 : 0,
      }),
    [terrain.taille_cellule_m, terrain.rotation_deg, rs, relief],
  )
  useEffect(() => () => materiau.dispose(), [materiau])

  const pointsContour = useMemo(
    () => versTuples(draperPolyligne(sommets.map(([x, y]) => ({ x, y })), relief, rs, true, 0.5, 0.06)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [relief, rs, terrain.contour],
  )

  return (
    <>
      <mesh geometry={geometrie} material={materiau} />
      {contour && <Line points={pointsContour} color={COULEUR_CONTOUR_ZONE} lineWidth={2.5} />}
    </>
  )
}

// --- Éléments : contours drapés (rendu complet au jalon J3) -------------------

function Elements({
  scenario,
  catalogue,
  relief,
  rs,
}: {
  scenario: ScenarioDetail
  catalogue: Catalogue
  relief: ReliefTerrain | null
  rs: RepereScene
}) {
  const vueTerrain = useUIStore((s) => s.vueGeometrie) === 'terrain'
  const traces = useMemo((): Trace[] => {
    const types = new Map(catalogue.types.map((t) => [t.slug, t]))
    return scenario.elements.filter((e) => e.visible).map((element): Trace => {
      // Vue terrain : capture relevée si disponible, sinon esquisse (spec 12.5).
      const geometrie = (vueTerrain && element.derniere_capture?.geometrie) || element.geometrie
      const contour = contourMonde(geometrie)
      const icone = iconeDuType(types.get(element.type_catalogue))
      if (contour.length < 2) {
        const s = grilleVersScene(contour[0], relief, rs, 0.15)
        return { id: element.id, point: s, couleur: icone.couleur }
      }
      const ferme = geometrie.type !== 'ligne'
      const points = draperPolyligne(contour, relief, rs, ferme, 0.5, 0.05)
      return { id: element.id, points: versTuples(points), couleur: icone.couleurContour }
    })
  }, [scenario.elements, catalogue.types, relief, rs, vueTerrain])

  return (
    <>
      {traces.map((t) =>
        'points' in t ? (
          <Line key={t.id} points={t.points} color={t.couleur} lineWidth={1.6} />
        ) : (
          <mesh key={t.id} position={[t.point.x, t.point.y, t.point.z]}>
            <sphereGeometry args={[0.18, 12, 8]} />
            <meshBasicMaterial color={t.couleur} />
          </mesh>
        ),
      )}
    </>
  )
}

type Trace =
  | { id: number; points: [number, number, number][]; couleur: number }
  | { id: number; point: PointScene; couleur: number }

function versTuples(points: PointScene[]): [number, number, number][] {
  return points.map((p) => [p.x, p.y, p.z])
}
