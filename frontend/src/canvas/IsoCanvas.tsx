import { Application, extend } from '@pixi/react'
import {
  Container,
  type FederatedPointerEvent,
  type FederatedWheelEvent,
  Graphics,
  Rectangle,
  Text,
} from 'pixi.js'
import { createElement, useCallback, useEffect, useRef, useState } from 'react'

import type { Geometrie, ScenarioDetail } from '../api/client'
import {
  useCreerElement,
  useModifierElement,
  useSupprimerElement,
  useTerrain,
} from '../api/hooks'
import { useUIStore } from '../state/uiStore'
import { trierParProfondeur } from './depthSort'
import { projeterCercle, projeterEllipse, tracerPolyligne } from './dessin'
import { ElementSprite } from './ElementSprite'
import {
  arrondir,
  contourPolygoneArrondi,
  distance,
  formatterMesure,
  mesureGeometrie,
  pointReference,
  translater,
} from './geometrieUtils'
import {
  appliquerPoignee,
  elementSousCurseur,
  type Poignee,
  poigneesPour,
  poigneeSousCurseur,
} from './hitTest'
import { COULEUR_FOND, COULEUR_GRILLE, COULEUR_SELECTION, COULEUR_SOL, ICONES } from './iconRegistry'
import {
  type Camera,
  ecranVersMonde,
  mondeVersEcran,
  type Point2D,
  tournerAutourPoint,
  zoomerVersPoint,
} from './projection'

extend({ Container, Graphics, Text })

const STYLE_MESURE = {
  fontFamily: 'system-ui, sans-serif',
  fontSize: 13,
  fill: 0x3a372f,
  stroke: { color: 0xf6f3ec, width: 4 },
}

const TAILLE_GRILLE = 24
const HIT_AREA = new Rectangle(-1e5, -1e5, 2e5, 2e5)

// Sensibilité de la rotation : radians par pixel de déplacement horizontal.
const ROTATION_PAR_PIXEL = 0.008

type Interaction =
  | { mode: 'pan'; ecranDepart: Point2D; cameraDepart: Camera }
  | { mode: 'rotation'; ecranDepart: Point2D; cameraDepart: Camera }
  | { mode: 'deplacement'; elementId: number; geometrieInitiale: Geometrie; mondeDepart: Point2D }
  | { mode: 'poignee'; elementId: number; geometrieInitiale: Geometrie; poignee: Poignee }

export function IsoCanvas({ scenario }: { scenario: ScenarioDetail }) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const interactionRef = useRef<Interaction | null>(null)

  const camera = useUIStore((s) => s.camera)
  const setCamera = useUIStore((s) => s.setCamera)
  const outilArme = useUIStore((s) => s.outilArme)
  const desarmerOutil = useUIStore((s) => s.desarmerOutil)
  const traceEnCours = useUIStore((s) => s.traceEnCours)
  const ajouterPointTrace = useUIStore((s) => s.ajouterPointTrace)
  const selectionId = useUIStore((s) => s.selectionId)
  const setSelection = useUIStore((s) => s.setSelection)

  const creerElement = useCreerElement(scenario.id)
  const modifierElement = useModifierElement(scenario.id)
  const supprimerElement = useSupprimerElement(scenario.id)
  const { data: terrain } = useTerrain(scenario.terrain_id)
  const tailleCelluleM = terrain?.taille_cellule_m ?? 0.4

  const [curseurMonde, setCurseurMonde] = useState<Point2D | null>(null)
  const [majEnfoncee, setMajEnfoncee] = useState(false)
  // Géométrie temporaire pendant un drag, avant validation par PUT au relâchement.
  const [geoTemporaire, setGeoTemporaire] = useState<{ id: number; geometrie: Geometrie } | null>(
    null,
  )

  const elementsTries = trierParProfondeur(scenario.elements)
  const geometrieEffective = (id: number, geometrie: Geometrie) =>
    geoTemporaire?.id === id ? geoTemporaire.geometrie : geometrie

  const elementSelectionne = scenario.elements.find((e) => e.id === selectionId) ?? null

  const terminerTrace = useCallback(() => {
    const outil = useUIStore.getState().outilArme
    const trace = useUIStore.getState().traceEnCours
    if (!outil) return
    if (outil.primitive === 'polygone' && trace.length >= 3) {
      creerElement.mutate({
        type_catalogue: outil.type,
        primitive_geometrique: 'polygone',
        geometrie: {
          type: 'polygone',
          points: trace,
          // Une mare polygonale démarre avec des angles arrondis (réglables
          // ensuite dans le panneau) ; les autres types gardent des angles vifs.
          rayon_angles: outil.type === 'mare' ? 0.6 : 0,
        },
      })
    } else if (outil.primitive === 'ligne' && trace.length >= 2) {
      creerElement.mutate({
        type_catalogue: outil.type,
        primitive_geometrique: 'ligne',
        geometrie: { type: 'ligne', points: trace },
      })
    }
    useUIStore.getState().desarmerOutil()
  }, [creerElement])

  // Raccourcis clavier : Entrée termine le tracé, Échap annule, Suppr supprime la sélection.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const cible = document.activeElement
      if (cible instanceof HTMLInputElement || cible instanceof HTMLTextAreaElement) return
      if (e.key === 'Enter') terminerTrace()
      if (e.key === 'Escape') {
        desarmerOutil()
        setSelection(null)
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectionId !== null) {
        supprimerElement.mutate(selectionId)
        setSelection(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [terminerTrace, desarmerOutil, setSelection, selectionId, supprimerElement])

  // Suivi de la touche Maj pour afficher le curseur de rotation de la vue.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => setMajEnfoncee(e.shiftKey)
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
    }
  }, [])

  const poserClic = (monde: Point2D) => {
    if (!outilArme) return
    const point: [number, number] = [arrondir(monde.x), arrondir(monde.y)]
    switch (outilArme.primitive) {
      case 'point':
        creerElement.mutate({
          type_catalogue: outilArme.type,
          primitive_geometrique: 'point',
          geometrie: { type: 'point', x: point[0], y: point[1] },
        })
        desarmerOutil()
        return
      case 'cercle':
        if (traceEnCours.length === 0) {
          ajouterPointTrace(point)
        } else {
          const [cx, cy] = traceEnCours[0]
          const rayon = distance({ x: cx, y: cy }, monde)
          if (rayon > 0.15) {
            creerElement.mutate({
              type_catalogue: outilArme.type,
              primitive_geometrique: 'cercle',
              geometrie: { type: 'cercle', centre_x: cx, centre_y: cy, rayon: arrondir(rayon) },
            })
            desarmerOutil()
          }
        }
        return
      case 'ellipse':
        if (traceEnCours.length === 0) {
          ajouterPointTrace(point)
        } else {
          const [cx, cy] = traceEnCours[0]
          const dx = monde.x - cx
          const dy = monde.y - cy
          const rayonX = Math.hypot(dx, dy)
          if (rayonX > 0.15) {
            // Le second clic fixe le grand rayon et l'orientation ; le petit
            // rayon démarre à 60 % et s'ajuste ensuite avec sa poignée.
            creerElement.mutate({
              type_catalogue: outilArme.type,
              primitive_geometrique: 'ellipse',
              geometrie: {
                type: 'ellipse',
                centre_x: cx,
                centre_y: cy,
                rayon_x: arrondir(rayonX),
                rayon_y: Math.max(0.15, arrondir(rayonX * 0.6)),
                rotation: arrondir(Math.atan2(dy, dx)),
              },
            })
            desarmerOutil()
          }
        }
        return
      case 'polygone': {
        // Pose rectangulaire (ex. poulailler) : deux clics aux coins opposés.
        if (ICONES[outilArme.type].poseRectangulaire) {
          if (traceEnCours.length === 0) {
            ajouterPointTrace(point)
          } else {
            const [x1, y1] = traceEnCours[0]
            const x2 = Math.abs(monde.x - x1) < 0.2 ? x1 + (monde.x >= x1 ? 0.2 : -0.2) : point[0]
            const y2 = Math.abs(monde.y - y1) < 0.2 ? y1 + (monde.y >= y1 ? 0.2 : -0.2) : point[1]
            creerElement.mutate({
              type_catalogue: outilArme.type,
              primitive_geometrique: 'polygone',
              geometrie: {
                type: 'polygone',
                points: [
                  [x1, y1],
                  [x2, y1],
                  [x2, y2],
                  [x1, y2],
                ],
                rayon_angles: 0,
              },
            })
            desarmerOutil()
          }
          return
        }
        const premier = traceEnCours[0]
        if (
          traceEnCours.length >= 3 &&
          premier &&
          distance({ x: premier[0], y: premier[1] }, monde) < 0.5
        ) {
          terminerTrace()
        } else {
          ajouterPointTrace(point)
        }
        return
      }
      case 'ligne':
        ajouterPointTrace(point)
        return
    }
  }

  const onPointerDown = (e: FederatedPointerEvent) => {
    const ecran = { x: e.global.x, y: e.global.y }
    const monde = ecranVersMonde(ecran, camera)

    // Maj + glisser : rotation de la vue, prioritaire sur toute autre interaction.
    if (e.shiftKey) {
      interactionRef.current = { mode: 'rotation', ecranDepart: ecran, cameraDepart: camera }
      return
    }

    if (outilArme) {
      poserClic(monde)
      return
    }

    // 1. Poignées d'édition de la sélection courante.
    if (elementSelectionne) {
      const geometrie = geometrieEffective(elementSelectionne.id, elementSelectionne.geometrie)
      const poignee = poigneeSousCurseur(geometrie, ecran, camera)
      if (poignee) {
        interactionRef.current = {
          mode: 'poignee',
          elementId: elementSelectionne.id,
          geometrieInitiale: geometrie,
          poignee,
        }
        return
      }
    }

    // 2. Sélection + début de déplacement d'un élément.
    const cible = elementSousCurseur(elementsTries, monde, ecran, camera)
    if (cible) {
      setSelection(cible.id)
      interactionRef.current = {
        mode: 'deplacement',
        elementId: cible.id,
        geometrieInitiale: cible.geometrie,
        mondeDepart: monde,
      }
      return
    }

    // 3. Fond : désélection et pan.
    setSelection(null)
    interactionRef.current = { mode: 'pan', ecranDepart: ecran, cameraDepart: camera }
  }

  const onPointerMove = (e: FederatedPointerEvent) => {
    const ecran = { x: e.global.x, y: e.global.y }
    const monde = ecranVersMonde(ecran, camera)
    if (outilArme) setCurseurMonde(monde)

    const interaction = interactionRef.current
    if (!interaction) return
    switch (interaction.mode) {
      case 'pan': {
        const { ecranDepart, cameraDepart } = interaction
        setCamera({
          ...cameraDepart,
          panX: cameraDepart.panX + (ecran.x - ecranDepart.x),
          panY: cameraDepart.panY + (ecran.y - ecranDepart.y),
        })
        return
      }
      case 'rotation': {
        const { ecranDepart, cameraDepart } = interaction
        // Souris vers la droite → sens antihoraire (angle négatif : à l'écran,
        // un angle de rotation positif tourne la scène en sens horaire).
        const delta = -(ecran.x - ecranDepart.x) * ROTATION_PAR_PIXEL
        setCamera(tournerAutourPoint(cameraDepart, ecranDepart, delta))
        return
      }
      case 'deplacement': {
        const dx = arrondir(monde.x - interaction.mondeDepart.x)
        const dy = arrondir(monde.y - interaction.mondeDepart.y)
        setGeoTemporaire({
          id: interaction.elementId,
          geometrie: translater(interaction.geometrieInitiale, dx, dy),
        })
        return
      }
      case 'poignee': {
        setGeoTemporaire({
          id: interaction.elementId,
          geometrie: appliquerPoignee(interaction.geometrieInitiale, interaction.poignee, monde),
        })
        return
      }
    }
  }

  const onPointerUp = async () => {
    const interaction = interactionRef.current
    interactionRef.current = null
    if (!interaction || interaction.mode === 'pan' || interaction.mode === 'rotation') return
    if (geoTemporaire && geoTemporaire.id === interaction.elementId) {
      try {
        await modifierElement.mutateAsync({
          elementId: interaction.elementId,
          data: { geometrie: geoTemporaire.geometrie },
        })
      } finally {
        setGeoTemporaire(null)
      }
    }
  }

  const onWheel = (e: FederatedWheelEvent) => {
    const facteur = e.deltaY < 0 ? 1.15 : 1 / 1.15
    setCamera(zoomerVersPoint(camera, { x: e.global.x, y: e.global.y }, facteur))
  }

  const drawGrille = useCallback(
    (g: Graphics) => {
      g.clear()
      const coin = (x: number, y: number) => mondeVersEcran({ x, y }, camera)
      const c0 = coin(0, 0)
      const c1 = coin(TAILLE_GRILLE, 0)
      const c2 = coin(TAILLE_GRILLE, TAILLE_GRILLE)
      const c3 = coin(0, TAILLE_GRILLE)
      g.moveTo(c0.x, c0.y)
      g.lineTo(c1.x, c1.y)
      g.lineTo(c2.x, c2.y)
      g.lineTo(c3.x, c3.y)
      g.closePath()
      g.fill(COULEUR_SOL)
      for (let i = 0; i <= TAILLE_GRILLE; i++) {
        const a = coin(i, 0)
        const b = coin(i, TAILLE_GRILLE)
        g.moveTo(a.x, a.y)
        g.lineTo(b.x, b.y)
        const c = coin(0, i)
        const d = coin(TAILLE_GRILLE, i)
        g.moveTo(c.x, c.y)
        g.lineTo(d.x, d.y)
      }
      g.stroke({ width: 1, color: COULEUR_GRILLE })
    },
    [camera],
  )

  // Aperçu de pose : forme fantôme suivant le curseur selon l'outil armé.
  const drawApercu = useCallback(
    (g: Graphics) => {
      g.clear()
      if (!outilArme || !curseurMonde) return
      const couleur = ICONES[outilArme.type].couleur
      switch (outilArme.primitive) {
        case 'point': {
          const p = mondeVersEcran(curseurMonde, camera)
          g.circle(p.x, p.y, 9 * Math.sqrt(camera.zoom))
          g.fill({ color: couleur, alpha: 0.5 })
          return
        }
        case 'cercle':
        case 'ellipse': {
          if (traceEnCours.length === 0) {
            const p = mondeVersEcran(curseurMonde, camera)
            g.circle(p.x, p.y, 4)
            g.fill(couleur)
            return
          }
          const [cx, cy] = traceEnCours[0]
          const dx = curseurMonde.x - cx
          const dy = curseurMonde.y - cy
          const rayon = Math.max(0.15, Math.hypot(dx, dy))
          const contourEcran =
            outilArme.primitive === 'cercle'
              ? projeterCercle({ x: cx, y: cy }, rayon, camera)
              : projeterEllipse({ x: cx, y: cy }, rayon, rayon * 0.6, Math.atan2(dy, dx), camera)
          tracerPolyligne(g, contourEcran, true)
          g.fill({ color: couleur, alpha: 0.3 })
          g.stroke({ width: 1.5, color: couleur })
          return
        }
        case 'polygone':
        case 'ligne': {
          // Aperçu de pose rectangulaire : rectangle entre le premier coin et le curseur.
          if (
            outilArme.primitive === 'polygone' &&
            ICONES[outilArme.type].poseRectangulaire &&
            traceEnCours.length === 1
          ) {
            const [x1, y1] = traceEnCours[0]
            const coins: Point2D[] = [
              { x: x1, y: y1 },
              { x: curseurMonde.x, y: y1 },
              { x: curseurMonde.x, y: curseurMonde.y },
              { x: x1, y: curseurMonde.y },
            ]
            tracerPolyligne(g, coins.map((p) => mondeVersEcran(p, camera)), true)
            g.fill({ color: couleur, alpha: 0.3 })
            g.stroke({ width: 1.5, color: couleur })
            return
          }
          const sommets: [number, number][] = [
            ...traceEnCours,
            [curseurMonde.x, curseurMonde.y],
          ]
          const enMonde =
            outilArme.primitive === 'polygone' && outilArme.type === 'mare' && sommets.length > 2
              ? contourPolygoneArrondi(sommets, 0.6)
              : sommets.map(([x, y]) => ({ x, y }))
          const points = enMonde.map((p) => mondeVersEcran(p, camera))
          tracerPolyligne(g, points, outilArme.primitive === 'polygone' && points.length > 2)
          if (outilArme.primitive === 'polygone' && points.length > 2) {
            g.fill({ color: couleur, alpha: 0.2 })
          }
          g.stroke({ width: 2, color: couleur })
          for (const [x, y] of sommets.slice(0, -1)) {
            const p = mondeVersEcran({ x, y }, camera)
            g.circle(p.x, p.y, 3.5)
            g.fill(couleur)
          }
          return
        }
      }
    },
    [outilArme, curseurMonde, traceEnCours, camera],
  )

  // Géométrie virtuelle de la forme en cours de pose, pour la mesure temps réel.
  const geometrieEnCoursDePose = (): Geometrie | null => {
    if (!outilArme || !curseurMonde) return null
    switch (outilArme.primitive) {
      case 'point':
        return null
      case 'cercle': {
        if (traceEnCours.length === 0) return null
        const [cx, cy] = traceEnCours[0]
        const rayon = Math.max(0.15, distance({ x: cx, y: cy }, curseurMonde))
        return { type: 'cercle', centre_x: cx, centre_y: cy, rayon }
      }
      case 'ellipse': {
        if (traceEnCours.length === 0) return null
        const [cx, cy] = traceEnCours[0]
        const rayonX = Math.max(0.15, distance({ x: cx, y: cy }, curseurMonde))
        return {
          type: 'ellipse',
          centre_x: cx,
          centre_y: cy,
          rayon_x: rayonX,
          rayon_y: rayonX * 0.6,
          rotation: 0,
        }
      }
      case 'polygone': {
        if (ICONES[outilArme.type].poseRectangulaire) {
          if (traceEnCours.length !== 1) return null
          const [x1, y1] = traceEnCours[0]
          return {
            type: 'polygone',
            points: [
              [x1, y1],
              [curseurMonde.x, y1],
              [curseurMonde.x, curseurMonde.y],
              [x1, curseurMonde.y],
            ],
            rayon_angles: 0,
          }
        }
        if (traceEnCours.length < 2) return null
        return {
          type: 'polygone',
          points: [...traceEnCours, [curseurMonde.x, curseurMonde.y]],
          rayon_angles: outilArme.type === 'mare' ? 0.6 : 0,
        }
      }
      case 'ligne': {
        if (traceEnCours.length === 0) return null
        return { type: 'ligne', points: [...traceEnCours, [curseurMonde.x, curseurMonde.y]] }
      }
    }
  }

  // Étiquette de mesure : près du curseur pendant la pose, au-dessus de la
  // forme pendant l'édition d'une poignée.
  let etiquetteMesure: { texte: string; x: number; y: number } | null = null
  if (outilArme && curseurMonde) {
    const geo = geometrieEnCoursDePose()
    const mesure = geo && mesureGeometrie(geo)
    if (mesure) {
      const p = mondeVersEcran(curseurMonde, camera)
      etiquetteMesure = { texte: formatterMesure(mesure, tailleCelluleM), x: p.x + 16, y: p.y - 26 }
    }
  } else if (geoTemporaire && interactionRef.current?.mode === 'poignee') {
    const mesure = mesureGeometrie(geoTemporaire.geometrie)
    if (mesure) {
      const p = mondeVersEcran(pointReference(geoTemporaire.geometrie), camera)
      etiquetteMesure = { texte: formatterMesure(mesure, tailleCelluleM), x: p.x + 12, y: p.y - 34 }
    }
  }

  const drawPoignees = useCallback(
    (g: Graphics) => {
      g.clear()
      if (!elementSelectionne) return
      const geometrie = geometrieEffective(elementSelectionne.id, elementSelectionne.geometrie)
      for (const { position } of poigneesPour(geometrie)) {
        const p = mondeVersEcran(position, camera)
        g.circle(p.x, p.y, 6)
        g.fill(0xfdfbf5)
        g.stroke({ width: 2, color: COULEUR_SELECTION })
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [elementSelectionne, geoTemporaire, camera],
  )

  return (
    <div
      ref={wrapperRef}
      className={`canvas-wrapper${majEnfoncee ? ' rotation-vue' : ''}`}
      style={majEnfoncee ? undefined : { cursor: outilArme ? 'crosshair' : 'grab' }}
    >
      <Application resizeTo={wrapperRef} background={COULEUR_FOND} antialias>
        <pixiContainer
          eventMode="static"
          hitArea={HIT_AREA}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerUpOutside={onPointerUp}
          onWheel={onWheel}
        >
          <pixiGraphics draw={drawGrille} eventMode="none" />
          {elementsTries.map((element) => (
            <ElementSprite
              key={element.id}
              element={element}
              geometrie={geometrieEffective(element.id, element.geometrie)}
              camera={camera}
              selectionnee={element.id === selectionId}
            />
          ))}
          <pixiGraphics draw={drawPoignees} eventMode="none" />
          <pixiGraphics draw={drawApercu} eventMode="none" />
          {etiquetteMesure &&
            // createElement contourne le typage JSX défaillant de pixiText,
            // faussé par les surcharges dépréciées du constructeur Text
            // (pixijs/pixi-react#500) — identique à l'exécution.
            createElement('pixiText', {
              text: etiquetteMesure.texte,
              x: etiquetteMesure.x,
              y: etiquetteMesure.y,
              style: STYLE_MESURE,
              eventMode: 'none',
            })}
        </pixiContainer>
      </Application>
    </div>
  )
}
