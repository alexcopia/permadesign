import { Line } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, PerspectiveCamera } from 'three'

import type { Catalogue, ReliefTerrain, ScenarioDetail } from '../api/client'
import { COULEUR_SELECTION } from '../canvas/iconRegistry'
import { useUIStore } from '../state/uiStore'
import type { RepereScene } from './relief'
import { construireRendus, type Libelle, type RenduPoint, type RenduSurface } from './rendusElements'

// Éléments du scénario drapés sur le relief (projeté) : surfaces et zones
// colorées, lignes en ruban à largeur réelle ou en trait, points en pastille
// sur tige, numéros de zone et altitudes des courbes de niveau. La sélection
// courante (faite en 2D) est surlignée. Visualisation seule (édition : J4).
export function ElementsDrapes({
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
  const selection = useUIStore((s) => s.selectionIds)
  const { rendus, libelles } = useMemo(
    () =>
      construireRendus(
        scenario.elements,
        new Map(catalogue.types.map((t) => [t.slug, t])),
        relief,
        rs,
        vueTerrain,
      ),
    [scenario.elements, catalogue.types, relief, rs, vueTerrain],
  )
  const textureRonde = useMemo(creerTextureRonde, [])
  useEffect(() => () => textureRonde.dispose(), [textureRonde])

  return (
    <>
      {rendus.map((r, k) => {
        const selectionne = selection.includes(r.id)
        if (r.genre === 'surface') return <Surface key={`s${k}`} rendu={r} selectionne={selectionne} />
        if (r.genre === 'point')
          return <Pastille key={`p${k}`} rendu={r} selectionne={selectionne} texture={textureRonde} />
        return (
          <group key={`l${k}`}>
            {r.points.length >= 2 && (
              <Line
                points={r.points}
                color={selectionne ? COULEUR_SELECTION : r.couleur}
                lineWidth={selectionne ? r.largeurPx + 1.5 : r.largeurPx}
                dashed={r.pointille}
                dashSize={0.3}
                gapSize={0.2}
              />
            )}
            {r.pointe?.map((segment, i) => (
              <Line key={i} points={segment} color={r.couleur} lineWidth={r.largeurPx} />
            ))}
          </group>
        )
      })}
      {libelles.map((l) => (
        <Etiquette key={`t${l.id}`} libelle={l} />
      ))}
    </>
  )
}

function Surface({ rendu, selectionne }: { rendu: RenduSurface; selectionne: boolean }) {
  const geometrie = useMemo(() => {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(rendu.positions, 3))
    return g
  }, [rendu.positions])
  useEffect(() => () => geometrie.dispose(), [geometrie])
  return (
    <>
      {rendu.positions.length > 0 && (
        <mesh geometry={geometrie} renderOrder={1 + rendu.ordre}>
          <meshBasicMaterial
            color={rendu.couleur}
            transparent
            opacity={rendu.opacite}
            depthWrite={false}
            side={DoubleSide}
            polygonOffset
            polygonOffsetFactor={-1}
            polygonOffsetUnits={-2 - 2 * rendu.ordre}
          />
        </mesh>
      )}
      {rendu.contour.length >= 2 && (
        <Line
          points={rendu.contour}
          color={selectionne ? COULEUR_SELECTION : rendu.couleurContour}
          lineWidth={selectionne ? 3 : 1.4}
          dashed={rendu.pointille}
          dashSize={0.4}
          gapSize={0.25}
        />
      )}
    </>
  )
}

// Pastille à taille fixe à l'écran, sur une tige plantée dans le sol.
function Pastille({
  rendu,
  selectionne,
  texture,
}: {
  rendu: RenduPoint
  selectionne: boolean
  texture: CanvasTexture
}) {
  const geometrie = useMemo(() => {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array([rendu.tete.x, rendu.tete.y, rendu.tete.z]), 3))
    return g
  }, [rendu.tete])
  useEffect(() => () => geometrie.dispose(), [geometrie])
  return (
    <>
      <Line
        points={[
          [rendu.sol.x, rendu.sol.y, rendu.sol.z],
          [rendu.tete.x, rendu.tete.y, rendu.tete.z],
        ]}
        color={0x5a554a}
        lineWidth={1}
      />
      <points geometry={geometrie}>
        <pointsMaterial
          size={selectionne ? 15 : 11}
          sizeAttenuation={false}
          color={selectionne ? COULEUR_SELECTION : rendu.couleur}
          map={texture}
          transparent
          alphaTest={0.4}
        />
      </points>
    </>
  )
}

// Disque blanc cerclé de sombre (teinté par la couleur du matériau).
function creerTextureRonde(): CanvasTexture {
  const taille = 64
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = taille
  const ctx = canvas.getContext('2d')!
  ctx.beginPath()
  ctx.arc(taille / 2, taille / 2, taille / 2 - 2, 0, Math.PI * 2)
  ctx.fillStyle = '#3a372f'
  ctx.fill()
  ctx.beginPath()
  ctx.arc(taille / 2, taille / 2, taille / 2 - 9, 0, Math.PI * 2)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  return new CanvasTexture(canvas)
}

// Libellé en sprite à taille fixe à l'écran (texte dessiné sur canvas) : pas
// de Html drei, dont le démontage pendant un rendu produit des avertissements.
const HAUTEUR_ETIQUETTE_PX = 22

function Etiquette({ libelle }: { libelle: Libelle }) {
  const { texture, ratio } = useMemo(() => creerTextureTexte(libelle.texte, libelle.zone), [libelle.texte, libelle.zone])
  useEffect(() => () => texture.dispose(), [texture])
  const camera = useThree((s) => s.camera)
  const hauteurEcran = useThree((s) => s.size.height)
  // sizeAttenuation=false : l'échelle s'exprime à distance 1 de la caméra.
  const fov = camera instanceof PerspectiveCamera ? camera.fov : 40
  const echelle = (HAUTEUR_ETIQUETTE_PX * 2 * Math.tan((fov * Math.PI) / 360)) / Math.max(1, hauteurEcran)
  return (
    <sprite position={libelle.position} scale={[echelle * ratio, echelle, 1]} renderOrder={10}>
      <spriteMaterial map={texture} sizeAttenuation={false} transparent depthTest={false} />
    </sprite>
  )
}

function creerTextureTexte(texte: string, zone: boolean): { texture: CanvasTexture; ratio: number } {
  const hauteur = 48
  const police = `${zone ? 'bold ' : ''}${zone ? 34 : 28}px system-ui, sans-serif`
  const mesure = document.createElement('canvas').getContext('2d')!
  mesure.font = police
  const largeur = Math.ceil(mesure.measureText(texte).width) + 16
  const canvas = document.createElement('canvas')
  canvas.width = largeur
  canvas.height = hauteur
  const ctx = canvas.getContext('2d')!
  ctx.font = police
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 6
  ctx.strokeStyle = 'rgba(253, 251, 245, 0.9)'
  ctx.strokeText(texte, largeur / 2, hauteur / 2)
  ctx.fillStyle = zone ? '#436d3b' : '#6b5a3e'
  ctx.fillText(texte, largeur / 2, hauteur / 2)
  const texture = new CanvasTexture(canvas)
  return { texture, ratio: largeur / hauteur }
}
