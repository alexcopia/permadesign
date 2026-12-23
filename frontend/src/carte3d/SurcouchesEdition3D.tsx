import { Line } from '@react-three/drei'
import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry, type CanvasTexture } from 'three'

import type { ElementScenario, FluxScenario, ReliefTerrain, ScenarioDetail, TypeCatalogue } from '../api/client'
import { contourMonde } from '../canvas/geometrieUtils'
import { poigneesPour } from '../canvas/hitTest'
import { COULEUR_FLUX, COULEUR_SELECTION } from '../canvas/iconRegistry'
import { geometrieEnCoursDePose } from '../canvas/poseGeometrie'
import type { Point2D } from '../canvas/projection'
import { type OutilArme, useUIStore } from '../state/uiStore'
import { couleurRessource, epaisseursFlux, ressourceDuFlux } from '../utils/echanges'
import { versTuples } from './camera'
import { agrandissement, draperPolyligne, grilleVersScene, pasDrapage, type PointScene, type RepereScene } from './relief'
import { traceFlux } from './useInteractions3D'

type Tuple3 = [number, number, number]

// Surcouches d'édition de la carte 3D, drapées sur le relief : flux (flèches),
// poignées de l'élément sélectionné, aperçu de la pose en cours.
export function SurcouchesEdition3D({
  scenario,
  territoire,
  relief,
  rs,
  selection,
  peutEditer,
  outilArme,
  typeOutil,
  traceEnCours,
  curseurMonde,
  texture,
}: {
  scenario: ScenarioDetail
  // Échanges en arcs pondérés, à la couleur de leur ressource.
  territoire: boolean
  relief: ReliefTerrain | null
  rs: RepereScene
  selection: ElementScenario | null
  peutEditer: boolean
  outilArme: OutilArme | null
  typeOutil: TypeCatalogue | undefined
  traceEnCours: [number, number][]
  curseurMonde: Point2D | null
  texture: CanvasTexture
}) {
  const selectionFluxId = useUIStore((s) => s.selectionFluxId)
  const fluxSourceId = useUIStore((s) => s.fluxSourceId)
  const modeFlux = useUIStore((s) => s.modeFlux)

  const facteur = agrandissement(rs)
  const pas = pasDrapage(relief)

  const flux = useMemo(() => {
    const parId = new Map(scenario.elements.map((e) => [e.id, e]))
    const epaisseurs = epaisseursFlux(scenario.flux)
    const trace = (f: FluxScenario) => draperPolyligne(traceFlux(f, parId, territoire), relief, rs, false, pas, 0.2 * facteur)
    return scenario.flux
      .filter((f) => f.visible)
      .map((f) => ({
        id: f.id,
        points: versTuples(trace(f)),
        couleur: territoire ? couleurRessource(ressourceDuFlux(f)) : COULEUR_FLUX,
        largeur: (territoire && epaisseurs.get(f.id)) || 2,
      }))
      .filter((f) => f.points.length >= 2)
  }, [scenario.flux, scenario.elements, relief, rs, territoire, pas, facteur])

  const poignees = useMemo(
    () =>
      selection && peutEditer && !outilArme
        ? poigneesPour(selection.geometrie).map(({ position }) => grilleVersScene(position, relief, rs, 0.15))
        : [],
    [selection, peutEditer, outilArme, relief, rs],
  )

  // Aperçu de la pose : forme en cours suivant le curseur, points déjà posés.
  const apercu = useMemo(() => {
    if (!outilArme || !curseurMonde) return null
    const g = geometrieEnCoursDePose(outilArme, typeOutil, traceEnCours, curseurMonde)
    const contour = g ? contourMonde(g) : []
    return {
      trait: contour.length >= 2 ? versTuples(draperPolyligne(contour, relief, rs, g?.type !== 'ligne', pas, 0.12 * facteur)) : [],
      points: [...traceEnCours.map(([x, y]) => ({ x, y })), curseurMonde].map((p) => grilleVersScene(p, relief, rs, 0.15)),
    }
  }, [outilArme, typeOutil, traceEnCours, curseurMonde, relief, rs, pas, facteur])

  // Source choisie en mode flux : repère sur son point de référence.
  const source = modeFlux && fluxSourceId != null ? scenario.elements.find((e) => e.id === fluxSourceId) : null

  return (
    <>
      {flux.map((f) => {
        const choisi = f.id === selectionFluxId
        return (
          <group key={`f${f.id}`}>
            <Line points={f.points} color={choisi ? COULEUR_SELECTION : f.couleur} lineWidth={f.largeur + (choisi ? 1.5 : 0)} />
            {pointe(f.points, facteur).map((segment, i) => (
              <Line key={i} points={segment} color={choisi ? COULEUR_SELECTION : f.couleur} lineWidth={f.largeur + (choisi ? 1.5 : 0)} />
            ))}
          </group>
        )
      })}
      {poignees.length > 0 && <Points points={poignees} couleur={COULEUR_SELECTION} taille={12} texture={texture} />}
      {apercu && apercu.trait.length >= 2 && (
        <Line points={apercu.trait} color={COULEUR_SELECTION} lineWidth={2} dashed dashSize={0.4 * facteur} gapSize={0.25 * facteur} />
      )}
      {apercu && <Points points={apercu.points} couleur={COULEUR_SELECTION} taille={8} texture={texture} />}
      {source && (
        <Points
          points={contourMonde(source.geometrie).slice(0, 1).map((p) => grilleVersScene(p, relief, rs, 0.3))}
          couleur={COULEUR_FLUX}
          taille={14}
          texture={texture}
        />
      )}
    </>
  )
}

// Pointe de flèche au bout d'un tracé (deux segments, longueur en mètres).
function pointe(points: Tuple3[], longueur: number): Tuple3[][] {
  if (points.length < 2) return []
  const [x1, y1, z1] = points[points.length - 1]
  const [x0, , z0] = points[points.length - 2]
  const angle = Math.atan2(z1 - z0, x1 - x0)
  return [-0.45, 0.45].map((d) => [
    [x1 - longueur * Math.cos(angle + d), y1, z1 - longueur * Math.sin(angle + d)],
    [x1, y1, z1],
  ])
}

// Pastilles à taille fixe à l'écran (poignées, points posés).
function Points({
  points,
  couleur,
  taille,
  texture,
}: {
  points: PointScene[]
  couleur: number
  taille: number
  texture: CanvasTexture
}) {
  const geometrie = useMemo(() => {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(points.flatMap((p) => [p.x, p.y, p.z])), 3))
    return g
  }, [points])
  useEffect(() => () => geometrie.dispose(), [geometrie])
  return (
    <points geometry={geometrie} renderOrder={20}>
      <pointsMaterial
        size={taille}
        sizeAttenuation={false}
        color={couleur}
        map={texture}
        transparent
        alphaTest={0.4}
        depthTest={false}
      />
    </points>
  )
}
