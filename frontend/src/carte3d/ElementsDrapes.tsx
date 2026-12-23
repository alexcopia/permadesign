import { Line } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { type ReactNode, useEffect, useMemo, useRef } from 'react'
import { BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, type Group, PerspectiveCamera, Vector3 } from 'three'

import type { Catalogue, ReliefTerrain, ScenarioDetail } from '../api/client'
import { pointReference } from '../canvas/geometrieUtils'
import {
  BAISSIERE_LISIBLE_PX,
  COULEUR_ALERTE,
  COULEUR_ALERTE_TRAIT,
  COULEUR_BAISSIERE,
  COULEUR_COMMENTAIRE_LU,
  COULEUR_COMMENTAIRE_NON_LU,
  COULEUR_COMMENTAIRE_TRAIT,
  COULEUR_COMMENTAIRE_TRAITE,
  COULEUR_RESSOURCES,
  COULEUR_SELECTION,
} from '../canvas/iconRegistry'
import type { Point2D } from '../canvas/projection'
import type { Baissieres } from '../canvas/useBaissieres'
import { useUIStore } from '../state/uiStore'
import type { EtatCommentairesElement } from '../utils/commentaires'
import { CourantDrape } from './CourantDrape'
import { agrandissement, draperPolyligne, grilleVersScene, pasDrapage, type RepereScene } from './relief'
import type { GeometrieTemporaire } from './useInteractions3D'
import { tramer } from './materiauTrame'
import { construireRendus, type Libelle, pointe, type RenduPoint, type RenduSurface } from './rendusElements'

// Éléments du scénario drapés sur le relief (projeté) : surfaces et zones
// colorées, lignes en ruban à largeur réelle ou en trait, points en pastille
// sur tige, numéros de zone et altitudes des courbes de niveau. La sélection
// courante (commune à la 2D) est surlignée. Affichage seulement : les
// interactions sont dans useInteractions3D.ts.
export function ElementsDrapes({
  scenario,
  catalogue,
  relief,
  rs,
  remplacement,
  texture,
  idsRessources,
  etatsCommentaires,
  baissieres,
}: {
  scenario: ScenarioDetail
  catalogue: Catalogue
  relief: ReliefTerrain | null
  rs: RepereScene
  // Géométrie en cours de glisser (déplacement, poignée), affichée à la place.
  remplacement?: GeometrieTemporaire | null
  texture: CanvasTexture
  // Éléments auxquels l'ERP rattache des ressources (pastille, spec 10.5).
  idsRessources?: Set<number>
  // Commentaires des lecteurs par élément (icône bulle ; orangée si non lus).
  etatsCommentaires?: Map<number, EtatCommentairesElement>
  // Repères, trop-pleins et pentes inversées des baissières.
  baissieres?: Baissieres
}) {
  const vueTerrain = useUIStore((s) => s.vueGeometrie) === 'terrain'
  const facteur = agrandissement(rs)
  const selection = useUIStore((s) => s.selectionIds)
  const { rendus, libelles } = useMemo(
    () =>
      construireRendus(
        remplacement
          ? scenario.elements.map((e) => (e.id === remplacement.id ? { ...e, geometrie: remplacement.geometrie, derniere_capture: null } : e))
          : scenario.elements,
        new Map(catalogue.types.map((t) => [t.slug, t])),
        relief,
        rs,
        vueTerrain,
      ),
    [scenario.elements, catalogue.types, relief, rs, vueTerrain, remplacement],
  )

  return (
    <>
      {rendus.map((r, k) => {
        const selectionne = selection.includes(r.id)
        if (r.genre === 'surface') return <Surface key={`s${k}`} rendu={r} selectionne={selectionne} facteur={facteur} />
        if (r.genre === 'point')
          return <Pastille key={`p${k}`} rendu={r} selectionne={selectionne} texture={texture} />
        if (r.genre === 'courant') return <CourantDrape key={`c${k}`} rendu={r} relief={relief} rs={rs} />
        return (
          <group key={`l${k}`}>
            {r.points.length >= 2 && (
              <Line
                points={r.points}
                color={selectionne ? COULEUR_SELECTION : r.couleur}
                lineWidth={selectionne ? r.largeurPx + 1.5 : r.largeurPx}
                dashed={r.pointille}
                dashSize={0.3 * facteur}
                gapSize={0.2 * facteur}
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
      {baissieres && <BaissieresDrapees baissieres={baissieres} masquee={remplacement?.id} relief={relief} rs={rs} />}
      <PastillesRessources elements={scenario.elements} ids={idsRessources} relief={relief} rs={rs} />
      <PastillesCommentaires elements={scenario.elements} etats={etatsCommentaires} relief={relief} rs={rs} />
    </>
  )
}

function Surface({ rendu, selectionne, facteur }: { rendu: RenduSurface; selectionne: boolean; facteur: number }) {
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
            {...(rendu.trame && tramer(rendu.trame))}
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
      {[rendu.contour, ...(rendu.trous ?? [])].map(
        (contour, i) =>
          contour.length >= 2 && (
            <Line
              key={i}
              points={contour}
              color={selectionne ? COULEUR_SELECTION : rendu.couleurContour}
              lineWidth={selectionne ? 3 : 1.4}
              dashed={rendu.pointille}
              dashSize={0.4 * facteur}
              gapSize={0.25 * facteur}
            />
          ),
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


// Baissières : repères (les siens au complet si elle est sélectionnée), chemin
// de l'eau en excès et alertes de pente inversée, comme en 2D.
function BaissieresDrapees({
  baissieres,
  masquee,
  relief,
  rs,
}: {
  baissieres: Baissieres
  // En cours de glisser : ses repères sont ceux d'avant.
  masquee?: number
  relief: ReliefTerrain | null
  rs: RepereScene
}) {
  const selection = useUIStore((s) => s.selectionIds)
  const alertes = useUIStore((s) => s.afficherAlertes)
  const texture = useMemo(creerTextureAlerte, [])
  useEffect(() => () => texture.dispose(), [texture])
  const { rendus, positions } = useMemo(() => {
    const visibles = [...baissieres.descriptions.values()].filter((b) => b.id !== masquee)
    const place = (p: Point2D, elevation: number): [number, number, number] => {
      const s = grilleVersScene(p, relief, rs, elevation)
      return [s.x, s.y, s.z]
    }
    const libelle = (id: number, texte: string, p: Point2D, elevation: number): Libelle => ({
      id,
      cle: texte,
      texte,
      position: place(p, elevation),
      zone: false,
    })
    return {
      rendus: visibles.map((b) => {
        const selectionnee = selection.includes(b.id)
        const chemin = baissieres.cascades.get(b.id)?.chemin ?? []
        const points = draperPolyligne(chemin, relief, rs, false, pasDrapage(relief), 0.1 * agrandissement(rs)).map((p): [number, number, number] => [p.x, p.y, p.z])
        const libelles = b.reperes ? [libelle(b.id, b.reperes.bs, b.pointCle, ELEVATION_REPERE_M)] : []
        if (b.reperes && selectionnee) {
          libelles.push(
            libelle(b.id, b.reperes.kp, b.pointCle, 0),
            libelle(b.id, b.reperes.klA, b.a, ELEVATION_REPERE_M / 2),
            libelle(b.id, b.reperes.klB, b.b, ELEVATION_REPERE_M / 2),
          )
        }
        return {
          id: b.id,
          // Sélectionnée : visible de partout.
          longueurM: selectionnee ? Infinity : b.longueurM,
          centre: place(b.pointCle, 0),
          libelles,
          points,
          fleche: pointe(points),
        }
      }),
      positions: visibles.flatMap((b) => b.pentesInversees.map((p) => place(p.milieu, ELEVATION_REPERE_M))),
    }
  }, [baissieres, masquee, relief, rs, selection])
  const echelle = useEchelleSprite(HAUTEUR_PASTILLE_PX)
  return (
    <>
      {rendus.map((r) => (
        <DePres key={r.id} centre={r.centre} longueurM={r.longueurM}>
          {r.libelles.map((l) => (
            <Etiquette key={l.cle} libelle={l} />
          ))}
          {[...(r.points.length > 1 ? [r.points] : []), ...r.fleche].map((segment, i) => (
            <Line key={i} points={segment} color={COULEUR_BAISSIERE} lineWidth={2} />
          ))}
        </DePres>
      ))}
      {alertes &&
        positions.map((position, i) => (
          <sprite key={i} position={position} scale={[echelle, echelle, 1]} renderOrder={13}>
            <spriteMaterial map={texture} sizeAttenuation={false} transparent depthTest={false} />
          </sprite>
        ))}
    </>
  )
}

// Contenu affiché tant que ce qu'il décrit se distingue à l'écran (comme en 2D).
function DePres({
  centre,
  longueurM,
  children,
}: {
  centre: [number, number, number]
  longueurM: number
  children: ReactNode
}) {
  const ref = useRef<Group>(null)
  const position = useMemo(() => new Vector3(...centre), [centre])
  useFrame(({ camera, size }) => {
    if (!ref.current || !(camera instanceof PerspectiveCamera)) return
    const pxParM = size.height / (2 * camera.position.distanceTo(position) * Math.tan((camera.fov * Math.PI) / 360))
    ref.current.visible = longueurM * pxParM >= BAISSIERE_LISIBLE_PX
  })
  return <group ref={ref}>{children}</group>
}

// Échelle d'un sprite de taille fixe à l'écran (sizeAttenuation=false : elle
// s'exprime à distance 1 de la caméra).
function useEchelleSprite(hauteurPx: number): number {
  const camera = useThree((s) => s.camera)
  const hauteurEcran = useThree((s) => s.size.height)
  const fov = camera instanceof PerspectiveCamera ? camera.fov : 40
  return (hauteurPx * 2 * Math.tan((fov * Math.PI) / 360)) / Math.max(1, hauteurEcran)
}

// Même dessin que l'alerte 2D (dessinerAlerte).
function creerTextureAlerte(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`
  ctx.beginPath()
  ctx.moveTo(32, 6)
  ctx.lineTo(60, 56)
  ctx.lineTo(4, 56)
  ctx.closePath()
  ctx.fillStyle = hex(COULEUR_ALERTE)
  ctx.fill()
  ctx.lineWidth = 4
  ctx.lineJoin = 'round'
  ctx.strokeStyle = ctx.fillStyle = hex(COULEUR_ALERTE_TRAIT)
  ctx.stroke()
  ctx.fillRect(29, 22, 6, 17)
  ctx.beginPath()
  ctx.arc(32, 47, 3.8, 0, Math.PI * 2)
  ctx.fill()
  return new CanvasTexture(canvas)
}

// Pastilles « ressources liées » : sprite à taille fixe à l'écran, au-dessus du
// point de référence de l'élément (même repère que le badge 2D).
const HAUTEUR_PASTILLE_PX = 20
const ELEVATION_PASTILLE_M = 1.4
const ELEVATION_REPERE_M = 0.9

function PastillesRessources({
  elements,
  ids,
  relief,
  rs,
}: {
  elements: ScenarioDetail['elements']
  ids?: Set<number>
  relief: ReliefTerrain | null
  rs: RepereScene
}) {
  const texture = useMemo(creerTexturePastille, [])
  useEffect(() => () => texture.dispose(), [texture])
  const camera = useThree((s) => s.camera)
  const hauteurEcran = useThree((s) => s.size.height)
  const positions = useMemo(
    () =>
      elements
        .filter((e) => e.visible && ids?.has(e.id))
        .map((e) => {
          const p = grilleVersScene(pointReference(e.geometrie), relief, rs, ELEVATION_PASTILLE_M)
          return { id: e.id, position: [p.x, p.y, p.z] as [number, number, number] }
        }),
    [elements, ids, relief, rs],
  )
  const fov = camera instanceof PerspectiveCamera ? camera.fov : 40
  const echelle = (HAUTEUR_PASTILLE_PX * 2 * Math.tan((fov * Math.PI) / 360)) / Math.max(1, hauteurEcran)
  return (
    <>
      {positions.map(({ id, position }) => (
        <sprite key={id} position={position} scale={[echelle, echelle, 1]} renderOrder={11}>
          <spriteMaterial map={texture} sizeAttenuation={false} transparent depthTest={false} />
        </sprite>
      ))}
    </>
  )
}

// Icônes « commentaires » : bulle posée au-dessus du point de référence
// (ancrage du sprite décalé vers le bas), comme en 2D.
function PastillesCommentaires({
  elements,
  etats,
  relief,
  rs,
}: {
  elements: ScenarioDetail['elements']
  etats?: Map<number, EtatCommentairesElement>
  relief: ReliefTerrain | null
  rs: RepereScene
}) {
  // Une texture par combinaison (non lu × traité).
  const textures = useMemo(
    () =>
      new Map(
        [false, true].flatMap((nonLu) =>
          [false, true].map((traite) => [cleTexture({ nonLu, traite }), creerTextureCommentaire({ nonLu, traite })]),
        ),
      ),
    [],
  )
  useEffect(
    () => () => {
      for (const t of textures.values()) t.dispose()
    },
    [textures],
  )
  const camera = useThree((s) => s.camera)
  const hauteurEcran = useThree((s) => s.size.height)
  const positions = useMemo(
    () =>
      elements
        .filter((e) => e.visible && etats?.has(e.id))
        .map((e) => {
          const p = grilleVersScene(pointReference(e.geometrie), relief, rs, ELEVATION_PASTILLE_M)
          return { id: e.id, etat: etats!.get(e.id)!, position: [p.x, p.y, p.z] as [number, number, number] }
        }),
    [elements, etats, relief, rs],
  )
  const fov = camera instanceof PerspectiveCamera ? camera.fov : 40
  const echelle = (HAUTEUR_PASTILLE_PX * 2 * Math.tan((fov * Math.PI) / 360)) / Math.max(1, hauteurEcran)
  return (
    <>
      {positions.map(({ id, etat, position }) => (
        <sprite key={id} position={position} scale={[echelle, echelle, 1]} center={[0.5, -0.55]} renderOrder={12}>
          <spriteMaterial map={textures.get(cleTexture(etat))} sizeAttenuation={false} transparent depthTest={false} />
        </sprite>
      ))}
    </>
  )
}

const cleTexture = ({ nonLu, traite }: EtatCommentairesElement) => `${nonLu}-${traite}`

// Même dessin que l'icône 2D (dessinerPastilleCommentaires).
function creerTextureCommentaire({ nonLu, traite }: EtatCommentairesElement): CanvasTexture {
  const t = 64
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = t
  const ctx = canvas.getContext('2d')!
  const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`
  const bulle = () => {
    ctx.beginPath()
    ctx.roundRect(6, 12, 46, 33, 10)
    ctx.moveTo(17, 44)
    ctx.lineTo(13, 56)
    ctx.lineTo(29, 44)
    ctx.closePath()
  }
  bulle()
  ctx.fillStyle = hex(nonLu ? COULEUR_COMMENTAIRE_NON_LU : COULEUR_COMMENTAIRE_LU)
  ctx.fill()
  ctx.lineWidth = 4
  ctx.strokeStyle = nonLu ? '#fdfbf5' : hex(COULEUR_COMMENTAIRE_TRAIT)
  ctx.stroke()
  ctx.beginPath()
  if (traite) {
    ctx.lineWidth = 5.5
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.strokeStyle = nonLu ? '#fdfbf5' : hex(COULEUR_COMMENTAIRE_TRAITE)
    ctx.moveTo(18, 28)
    ctx.lineTo(26, 36)
    ctx.lineTo(40, 21)
  } else {
    ctx.lineWidth = 3.5
    ctx.moveTo(16, 24)
    ctx.lineTo(42, 24)
    ctx.moveTo(16, 33)
    ctx.lineTo(33, 33)
  }
  ctx.stroke()
  if (nonLu) {
    ctx.beginPath()
    ctx.arc(51, 13, 9, 0, Math.PI * 2)
    ctx.fillStyle = '#c0392b'
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = '#fdfbf5'
    ctx.stroke()
  }
  return new CanvasTexture(canvas)
}

// Même dessin que la pastille 2D (dessinerPastilleRessources).
function creerTexturePastille(): CanvasTexture {
  const t = 64
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = t
  const ctx = canvas.getContext('2d')!
  ctx.beginPath()
  ctx.arc(t / 2, t / 2, t / 2 - 4, 0, Math.PI * 2)
  ctx.fillStyle = `#${COULEUR_RESSOURCES.toString(16).padStart(6, '0')}`
  ctx.fill()
  ctx.lineWidth = 5
  ctx.strokeStyle = '#fdfbf5'
  ctx.stroke()
  ctx.lineWidth = 4.5
  for (const d of [-7, 7]) {
    ctx.beginPath()
    ctx.roundRect(t / 2 + d - 11, t / 2 - d - 7, 22, 14, 7)
    ctx.stroke()
  }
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
