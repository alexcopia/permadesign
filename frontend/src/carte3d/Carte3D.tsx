import type { CameraControls } from '@react-three/drei'
import { Line } from '@react-three/drei'
import { useEffect, useMemo, useRef, useState } from 'react'

import type { BilanModele, Catalogue, ReliefTerrain, ScenarioDetail, Terrain } from '../api/client'
import { useImporterRelief, useModeleTerrain, useRelief, useTerrain } from '../api/hooks'
import { calculerEmprise, contourParcelle, sommetsSol } from '../canvas/emprise'
import { contourMonde } from '../canvas/geometrieUtils'
import { pointDansPolygone } from '../canvas/hitTest'
import { COULEUR_CONTOUR_ZONE, iconeDuType } from '../canvas/iconRegistry'
import type { Point2D } from '../canvas/projection'
import { useUIStore } from '../state/uiStore'
import { BasculeMoteur } from './BasculeMoteur'
import { COULEUR_DEBLAI, COULEUR_REMBLAI } from './materiauSol'
import {
  altitudeGrille,
  draperPolyligne,
  grilleVersScene,
  type PointScene,
  reliefProjete,
  type RepereScene,
} from './relief'
import {
  CanvasCarte,
  INCLINAISON_DEFAUT,
  LegendeRelief,
  SelecteurExageration,
  SolRelief,
  type TailleCanvas,
} from './sceneCommune'
import { cadrerSurPoints, versTuples } from './camera'

interface Props {
  scenario: ScenarioDetail
  catalogue: Catalogue
}

// Carte 3D : relief réel du terrain (MNT IGN), grille de conception drapée,
// parcelle et éléments drapés. Relief « projeté » = relief initial
// (préexistant, jamais modifié) + modelé des ouvrages du scénario (mares,
// fossés, baissières, terrassements…), avec teinte déblai / remblai et bilan.
// Navigation : voir CanvasCarte. Édition : jalon J4 (moteur 2D en attendant).
export function Carte3D({ scenario, catalogue }: Props) {
  const { data: terrain } = useTerrain(scenario.terrain_id)
  const { data: reliefInitial, isLoading } = useRelief(scenario.terrain_id)
  const { data: modele } = useModeleTerrain(scenario.id)
  const [vueInitiale, setVueInitiale] = useState(false)
  const [deblaiRemblai, setDeblaiRemblai] = useState(true)
  const importer = useImporterRelief(scenario.terrain_id)
  const exageration = useUIStore((s) => s.exagerationRelief)
  const controlsRef = useRef<CameraControls>(null)
  const [plan, setPlan] = useState(false)
  const [tailleCanvas, setTailleCanvas] = useState<TailleCanvas>({ largeur: 0, hauteur: 0 })

  // Relief affiché : initial, ou projeté avec le modelé des ouvrages.
  const projete = useMemo(
    () => (reliefInitial && modele?.patchs.length ? reliefProjete(reliefInitial, modele.patchs) : null),
    [reliefInitial, modele],
  )
  const relief = (!vueInitiale && projete?.relief) || reliefInitial
  const deltas = !vueInitiale ? projete?.deltas : undefined

  const sommets: Point2D[] = useMemo(() => {
    const contour = contourParcelle(terrain?.contour)
    return sommetsSol(contour, calculerEmprise(contour)).map(([x, y]) => ({ x, y }))
  }, [terrain?.contour])

  // Altitude de référence (Y = 0) : celle du centre de la parcelle (relief
  // initial), qui reste ainsi en place quand l'exagération verticale ou la
  // vue initiale / projetée change.
  const rs: RepereScene | null = useMemo(() => {
    if (!terrain) return null
    const e = calculerEmprise(contourParcelle(terrain.contour))
    const centre = { x: (e.minX + e.maxX) / 2, y: (e.minY + e.maxY) / 2 }
    return {
      repere: terrain,
      altitudeReference: reliefInitial ? altitudeGrille(reliefInitial, terrain, centre)! : 0,
      exageration,
    }
  }, [terrain, reliefInitial, exageration])

  const cadrer = (transition: boolean) => {
    if (!rs) return
    cadrerSurPoints(
      controlsRef.current,
      sommets.map((p) => grilleVersScene(p, relief, rs)),
      transition,
    )
  }

  // Cadrage initial (une fois le canvas dimensionné) : nord en haut, vue
  // inclinée sur la parcelle.
  const cadre = useRef<string | null>(null)
  useEffect(() => {
    const pret = terrain && !isLoading && tailleCanvas.largeur > 0
    const cle = pret ? `${terrain.id}:${reliefInitial ? 'relief' : 'plat'}` : null
    if (!cle || cadre.current === cle || !controlsRef.current) return
    cadre.current = cle
    void controlsRef.current.rotateTo(0, INCLINAISON_DEFAUT, false)
    cadrer(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terrain, reliefInitial, isLoading, tailleCanvas])

  const basculerPlan = () => {
    const c = controlsRef.current
    if (!c) return
    void c.rotatePolarTo(plan ? INCLINAISON_DEFAUT : 0, true)
    setPlan(!plan)
  }

  return (
    <div className="canvas-wrapper carte3d">
      <CanvasCarte controlsRef={controlsRef} onTaille={setTailleCanvas}>
        {terrain && rs && (
          <>
            <Sol
              terrain={terrain}
              relief={relief ?? null}
              rs={rs}
              sommets={sommets}
              deltas={deltas}
              deblaiRemblai={deblaiRemblai}
            />
            <Elements scenario={scenario} catalogue={catalogue} relief={relief ?? null} rs={rs} />
          </>
        )}
      </CanvasCarte>

      <div className="canvas-outils-vue">
        <BasculeMoteur />
        <button type="button" className="canvas-hud-btn" onClick={basculerPlan} aria-pressed={plan}>
          {plan ? '⬔ Perspective' : '▦ Plan'}
        </button>
        <button type="button" className="canvas-hud-btn" onClick={() => cadrer(true)} title="Cadrer sur le terrain">
          ⤢ Ajuster
        </button>
        <SelecteurExageration />
        {projete && (
          <>
            <button
              type="button"
              className="canvas-hud-btn"
              onClick={() => setVueInitiale(!vueInitiale)}
              aria-pressed={vueInitiale}
              title="Relief initial (préexistant, tel qu’importé) ou projeté avec le modelé des ouvrages"
            >
              {vueInitiale ? 'Relief initial' : 'Relief projeté'}
            </button>
            {!vueInitiale && (
              <button
                type="button"
                className="canvas-hud-btn"
                onClick={() => setDeblaiRemblai(!deblaiRemblai)}
                aria-pressed={deblaiRemblai}
                title="Teinter le déblai (ocre) et le remblai (bleu)"
              >
                Déblai / remblai
              </button>
            )}
          </>
        )}
      </div>
      {projete && modele && <BilanModeleEncart bilan={modele.bilan} />}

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

// --- Sol : relief (ou plat), parcelle claire et grille ------------------------

function Sol({
  terrain,
  relief,
  rs,
  sommets,
  deltas,
  deblaiRemblai,
}: {
  terrain: Terrain
  relief: ReliefTerrain | null
  rs: RepereScene
  sommets: Point2D[]
  deltas?: Float32Array
  deblaiRemblai: boolean
}) {
  const masque = useMemo(() => {
    const polygone = sommets.map((p) => [p.x, p.y] as [number, number])
    return (g: Point2D) => (pointDansPolygone(g, polygone) ? 1 : 0)
  }, [sommets])
  const pointsContour = useMemo(
    () => versTuples(draperPolyligne(sommets, relief, rs, true, 0.5, 0.06)),
    [sommets, relief, rs],
  )
  return (
    <>
      <SolRelief
        terrain={terrain}
        relief={relief}
        rs={rs}
        sommets={sommets}
        masque={masque}
        deltas={deltas}
        deblaiRemblai={deblaiRemblai}
      />
      {terrain.contour && <Line points={pointsContour} color={COULEUR_CONTOUR_ZONE} lineWidth={2.5} />}
    </>
  )
}

// --- Bilan du modelé ---------------------------------------------------------

const m3 = (v: number) => `${v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} m³`
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`

// Volumes en place (compactés, ceux du terrain) de tous les ouvrages.
function BilanModeleEncart({ bilan }: { bilan: BilanModele }) {
  const solde = bilan.solde_m3
  return (
    <div className="bilan-modele" title="Volumes en place (compactés), calculés sur le relief réel">
      <span>
        <i style={{ background: hex(COULEUR_DEBLAI) }} /> Déblai {m3(bilan.deblai_m3)}
      </span>
      <span>
        <i style={{ background: hex(COULEUR_REMBLAI) }} /> Remblai {m3(bilan.remblai_m3)}
      </span>
      <span className="solde">
        {Math.abs(solde) < 0.05
          ? 'Équilibré'
          : solde > 0
            ? `Excédent ${m3(solde)} à évacuer ou réemployer`
            : `Apport ${m3(-solde)} nécessaire`}
      </span>
    </div>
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
