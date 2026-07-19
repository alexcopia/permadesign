import { Application, extend } from '@pixi/react'
import {
  Container,
  type FederatedPointerEvent,
  type FederatedWheelEvent,
  Graphics,
  Rectangle,
  Text,
} from 'pixi.js'
import {
  createElement,
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'

import type {
  Catalogue,
  ElementScenario,
  Geometrie,
  ScenarioDetail,
  SignalementScenario,
  TypeCatalogue,
} from '../api/client'
import {
  useAjouterElementPerspective,
  useCreerAnnotation,
  useCreerElement,
  useModifierAnnotation,
  useModifierElement,
  useRetirerElementPerspective,
  useSupprimerAnnotation,
  useSupprimerElement,
  useTerrain,
} from '../api/hooks'
import { useUIStore } from '../state/uiStore'
import { trierParProfondeur } from './depthSort'
import {
  dessinerBadge,
  dessinerFleche,
  dessinerZone,
  projeterCercle,
  projeterEllipse,
  tracerPolyligne,
} from './dessin'
import { ElementSprite } from './ElementSprite'
import {
  ajouterSommet,
  arrondir,
  contourPolygoneArrondi,
  distance,
  formatterMesure,
  mesureGeometrie,
  pointReference,
  pointsAffichage,
  supprimerSommet,
  translater,
} from './geometrieUtils'
import {
  appliquerPoignee,
  areteSousCurseur,
  elementSousCurseur,
  fluxSousCurseur,
  type Poignee,
  poigneesPour,
  poigneeSousCurseur,
  pointDansPolygone,
} from './hitTest'
import { COULEUR_FLUX, COULEUR_FOND, COULEUR_GRILLE, COULEUR_SELECTION, COULEUR_SOL, couleurZonePermacole, iconeDuType } from './iconRegistry'
import { editionPossible, elementVisibleAuPalier, formeReduiteEnPoint, palierPourZoom } from './lod'
import {
  cadrer,
  type Camera,
  ecranVersMonde,
  mondeVersEcran,
  type Point2D,
  tournerAutourPoint,
  zoomerVersPoint,
} from './projection'
import { accrocher } from './snapping'
import { BoussoleNord } from './BoussoleNord'
import { AnnotationsCouche } from './AnnotationsCouche'
import { EchelleCarre } from './EchelleCarre'
import { MenuElement } from './MenuElement'
import { DECALAGE_COPIE, proprietesCopie } from '../utils/copie'
import { formatterGps, grilleVersGps } from '../utils/geo'

extend({ Container, Graphics, Text })

const ROTATION_PAR_PIXEL = 0.008
const TAILLE_GRILLE = 24
const HIT_AREA = new Rectangle(-1e5, -1e5, 2e5, 2e5)

const STYLE_MESURE = {
  fontFamily: 'system-ui, sans-serif',
  fontSize: 13,
  fill: 0x3a372f,
  stroke: { color: 0xf6f3ec, width: 4 },
}

const STYLE_ZONE = {
  fontFamily: 'system-ui, sans-serif',
  fontSize: 13,
  fontWeight: '700',
  fill: 0x2e4429,
  stroke: { color: 0xf6f3ec, width: 3 },
}

type Interaction =
  | { mode: 'pan'; ecranDepart: Point2D; cameraDepart: Camera }
  | { mode: 'rotation'; ecranDepart: Point2D; cameraDepart: Camera }
  | { mode: 'rectangle'; ecranDepart: Point2D }
  | { mode: 'deplacement'; elementId: number; geometrieInitiale: Geometrie; mondeDepart: Point2D }
  | { mode: 'poignee'; elementId: number; geometrieInitiale: Geometrie; poignee: Poignee }

interface Props {
  scenario: ScenarioDetail
  catalogue: Catalogue
  signalements: SignalementScenario[]
  onExtremitesFlux: (sourceId: number, destinationId: number) => void
}

export function IsoCanvas({ scenario, catalogue, signalements, onExtremitesFlux }: Props) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const interactionRef = useRef<Interaction | null>(null)

  const camera = useUIStore((s) => s.camera)
  const setCamera = useUIStore((s) => s.setCamera)
  const outilArme = useUIStore((s) => s.outilArme)
  const desarmerOutil = useUIStore((s) => s.desarmerOutil)
  const traceEnCours = useUIStore((s) => s.traceEnCours)
  const ajouterPointTrace = useUIStore((s) => s.ajouterPointTrace)
  const selectionIds = useUIStore((s) => s.selectionIds)
  const setSelection = useUIStore((s) => s.setSelection)
  const toggleSelection = useUIStore((s) => s.toggleSelection)
  const selectionFluxId = useUIStore((s) => s.selectionFluxId)
  const setSelectionFlux = useUIStore((s) => s.setSelectionFlux)
  const modeFlux = useUIStore((s) => s.modeFlux)
  const fluxSourceId = useUIStore((s) => s.fluxSourceId)
  const setFluxSource = useUIStore((s) => s.setFluxSource)
  const setModeFlux = useUIStore((s) => s.setModeFlux)
  const vueGeometrie = useUIStore((s) => s.vueGeometrie)
  const unites = useUIStore((s) => s.unites)

  const creerElement = useCreerElement(scenario.id)
  const modifierElement = useModifierElement(scenario.id)
  const supprimerElement = useSupprimerElement(scenario.id)
  const ajouterElementPerspective = useAjouterElementPerspective(scenario.id)
  const retirerElementPerspective = useRetirerElementPerspective(scenario.id)
  const creerAnnotation = useCreerAnnotation(scenario.id)
  const modifierAnnotation = useModifierAnnotation(scenario.id)
  const supprimerAnnotation = useSupprimerAnnotation(scenario.id)
  const { data: terrain } = useTerrain(scenario.terrain_id)
  const tailleCelluleM = terrain?.taille_cellule_m ?? 0.4

  // Emprise du terrain : contour de parcelle (coordonnées de grille) ou, à
  // défaut, un carré fixe. Sert au dessin du sol/grille et au cadrage caméra.
  const contourGrille =
    terrain?.contour && terrain.contour.length >= 3
      ? (terrain.contour as [number, number][])
      : null
  const emprise = contourGrille
    ? {
        minX: Math.min(...contourGrille.map((p) => p[0])),
        maxX: Math.max(...contourGrille.map((p) => p[0])),
        minY: Math.min(...contourGrille.map((p) => p[1])),
        maxY: Math.max(...contourGrille.map((p) => p[1])),
      }
    : { minX: 0, maxX: TAILLE_GRILLE, minY: 0, maxY: TAILLE_GRILLE }

  const [curseurMonde, setCurseurMonde] = useState<Point2D | null>(null)
  const [rectangleSelection, setRectangleSelection] = useState<{ a: Point2D; b: Point2D } | null>(null)
  const [geoTemporaire, setGeoTemporaire] = useState<{ id: number; geometrie: Geometrie } | null>(null)
  const [majEnfoncee, setMajEnfoncee] = useState(false)
  const altRef = useRef(false)
  // Coordonnées GPS du dernier clic (HUD) et repère « + » posé en terrain vide.
  const [coordsGps, setCoordsGps] = useState<{ lat: number; lon: number } | null>(null)
  const [marqueurMonde, setMarqueurMonde] = useState<Point2D | null>(null)
  // Menu contextuel (clic droit dans l'emprise), positionné dans le wrapper.
  // elementId null = clic sur terrain vide (coller uniquement).
  const [menu, setMenu] = useState<
    { x: number; y: number; monde: Point2D; elementId: number | null } | null
  >(null)
  const pressePapierVide = useUIStore((s) => s.pressePapier.length === 0)

  // Réinitialise le HUD/repère au changement de scénario.
  useEffect(() => {
    setCoordsGps(null)
    setMarqueurMonde(null)
  }, [scenario.id])

  // --- Préparation des données -------------------------------------------

  const typesParSlug = new Map<string, TypeCatalogue>(catalogue.types.map((t) => [t.slug, t]))
  const estZone = (e: ElementScenario) => typesParSlug.get(e.type_catalogue)?.est_zone != null
  const estGuilde = (e: ElementScenario) =>
    Boolean(typesParSlug.get(e.type_catalogue)?.cultivable)

  const palier = palierPourZoom(camera.zoom)
  // Pas de la grille visible, en cellules par rectangle dessiné (0 = pas de
  // grille au palier le plus éloigné). Partagé par le rendu et l'échelle.
  const pasGrille = palier === 1 ? 1 : palier === 2 ? 2 : palier === 3 ? 6 : 0
  const vueTerrain = vueGeometrie === 'terrain'
  // Paliers 3-4 en lecture seule ; la vue terrain aussi (l'édition porte sur l'esquisse).
  const peutEditer = editionPossible(palier) && !vueTerrain

  // Géométrie affichée : capture terrain si disponible en vue terrain, sinon
  // esquisse (repli automatique, trait pointillé) — spec 12.5.
  const geometrieAffichee = (e: ElementScenario): { geometrie: Geometrie; repli: boolean } => {
    if (geoTemporaire?.id === e.id) return { geometrie: geoTemporaire.geometrie, repli: false }
    if (vueTerrain) {
      if (e.derniere_capture) return { geometrie: e.derniere_capture.geometrie, repli: false }
      return { geometrie: e.geometrie, repli: true }
    }
    return { geometrie: e.geometrie, repli: false }
  }

  const zones = scenario.elements.filter((e) => estZone(e) && e.visible)
  const zonesPermacoles = zones
    .filter((e) => typesParSlug.get(e.type_catalogue)?.est_zone === 'permacole')
    .sort(
      (a, b) =>
        Number(a.attributs?.numero_zone ?? 99) - Number(b.attributs?.numero_zone ?? 99),
    )
  const zonesFonctionnelles = zones.filter(
    (e) => typesParSlug.get(e.type_catalogue)?.est_zone === 'fonctionnelle',
  )
  const contoursZonesPermacoles = zonesPermacoles
    .map((z) => z.geometrie)
    .filter((g): g is Extract<Geometrie, { type: 'polygone' }> => g.type === 'polygone')
    .map((g) => g.points)

  const elementsCanvas = scenario.elements.filter(
    (e) =>
      !estZone(e) &&
      e.visible &&
      elementVisibleAuPalier(palier, false, estGuilde(e)),
  )
  const elementsTries = trierParProfondeur(
    elementsCanvas.map((e) => ({ ...e, geometrie: geometrieAffichee(e).geometrie })),
  )

  const elementsParId = new Map(scenario.elements.map((e) => [e.id, e]))
  const idsAvecSignalement = new Set(
    signalements.filter((s) => s.statut === 'en_attente' && s.element_id != null).map((s) => s.element_id),
  )

  // Tracés des flux : le long du chemin rattaché, sinon entre points de référence.
  const tracesFlux =
    palier <= 2
      ? scenario.flux
          .filter((flux) => flux.visible)
          .map((flux) => {
          const source = elementsParId.get(flux.source_id)
          const destination = elementsParId.get(flux.destination_id)
          const chemin = flux.chemin_id != null ? elementsParId.get(flux.chemin_id) : null
          let trace: Point2D[] = []
          if (chemin && chemin.geometrie.type === 'ligne') {
            trace = pointsAffichage(chemin.geometrie).map(([x, y]) => mondeVersEcran({ x, y }, camera))
          } else if (source && destination) {
            trace = [
              mondeVersEcran(pointReference(geometrieAffichee(source).geometrie), camera),
              mondeVersEcran(pointReference(geometrieAffichee(destination).geometrie), camera),
            ]
          }
          return { flux, trace }
        })
      : []

  const selectionPrincipale =
    selectionIds.length === 1 ? (elementsParId.get(selectionIds[0]) ?? null) : null

  // --- Pose (paradigme city-builder) --------------------------------------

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
          rayon_angles: outil.type === 'mare' ? 0.6 : 0,
        },
      })
    } else if (outil.primitive === 'ligne' && trace.length >= 2) {
      creerElement.mutate({
        type_catalogue: outil.type,
        primitive_geometrique: 'ligne',
        geometrie: { type: 'ligne', points: trace, mode: 'angulaire' },
      })
    }
    useUIStore.getState().desarmerOutil()
  }, [creerElement])

  // Copie la sélection courante dans le presse-papier (snapshots de propriétés).
  const copierSelection = useCallback(() => {
    const ids = useUIStore.getState().selectionIds
    const aCopier = scenario.elements.filter((e) => ids.includes(e.id))
    if (aCopier.length > 0) useUIStore.getState().copier(aCopier)
  }, [scenario.elements])

  // Colle le presse-papier : un nouvel élément indépendant par copie, décalé
  // progressivement à chaque collage pour ne pas empiler les copies.
  const collerPressePapier = useCallback(async () => {
    const { pressePapier, nbCollages } = useUIStore.getState()
    if (pressePapier.length === 0) return
    const decalage = DECALAGE_COPIE * (nbCollages + 1)
    const nouveauxIds: number[] = []
    for (const src of pressePapier) {
      const cree = await creerElement.mutateAsync(proprietesCopie(src, decalage, decalage))
      nouveauxIds.push(cree.id)
    }
    useUIStore.getState().enregistrerCollage()
    setSelection(nouveauxIds)
  }, [creerElement, setSelection])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      altRef.current = e.altKey
      setMajEnfoncee(e.shiftKey)
      const cible = document.activeElement
      if (cible instanceof HTMLInputElement || cible instanceof HTMLTextAreaElement) return
      if (e.ctrlKey || e.metaKey) {
        const touche = e.key.toLowerCase()
        if (touche === 'c') {
          copierSelection()
          e.preventDefault()
          return
        }
        if (touche === 'v') {
          if (peutEditer) collerPressePapier()
          e.preventDefault()
          return
        }
      }
      if (e.key === 'Enter') terminerTrace()
      if (e.key === 'Escape') {
        desarmerOutil()
        setSelection([])
        setSelectionFlux(null)
        setModeFlux(false)
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && peutEditer) {
        for (const id of useUIStore.getState().selectionIds) supprimerElement.mutate(id)
        setSelection([])
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      altRef.current = e.altKey
      setMajEnfoncee(e.shiftKey)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [
    terminerTrace,
    desarmerOutil,
    setSelection,
    setSelectionFlux,
    setModeFlux,
    supprimerElement,
    peutEditer,
    copierSelection,
    collerPressePapier,
  ])

  const poserClic = (mondeBrut: Point2D, terminer = false) => {
    if (!outilArme) return
    // Accrochage grille + contours de zones, dérogation via Alt (spec 12.4).
    const monde = accrocher(mondeBrut, contoursZonesPermacoles, altRef.current)
    const point: [number, number] = [arrondir(monde.x), arrondir(monde.y)]
    const type = typesParSlug.get(outilArme.type)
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
      case 'ellipse':
        if (traceEnCours.length === 0) {
          ajouterPointTrace(point)
        } else {
          const [cx, cy] = traceEnCours[0]
          const dx = monde.x - cx
          const dy = monde.y - cy
          const rayon = Math.hypot(dx, dy)
          if (rayon > 0.15) {
            creerElement.mutate({
              type_catalogue: outilArme.type,
              primitive_geometrique: outilArme.primitive,
              geometrie:
                outilArme.primitive === 'cercle'
                  ? { type: 'cercle', centre_x: cx, centre_y: cy, rayon: arrondir(rayon) }
                  : {
                      type: 'ellipse',
                      centre_x: cx,
                      centre_y: cy,
                      rayon_x: arrondir(rayon),
                      rayon_y: Math.max(0.15, arrondir(rayon * 0.6)),
                      rotation: arrondir(Math.atan2(dy, dx)),
                    },
            })
            desarmerOutil()
          }
        }
        return
      case 'polygone': {
        if (type?.pose_rectangulaire) {
          if (traceEnCours.length === 0) {
            ajouterPointTrace(point)
          } else {
            const [x1, y1] = traceEnCours[0]
            const x2 = Math.abs(monde.x - x1) < 0.2 ? x1 + 0.2 : point[0]
            const y2 = Math.abs(monde.y - y1) < 0.2 ? y1 + 0.2 : point[1]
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
        } else if (terminer) {
          // Ctrl+clic : pose ce dernier point puis termine (comme Entrée).
          ajouterPointTrace(point)
          terminerTrace()
        } else {
          ajouterPointTrace(point)
        }
        return
      }
      case 'ligne':
        ajouterPointTrace(point)
        if (terminer) terminerTrace()
        return
    }
  }

  // --- Interactions pointeur ----------------------------------------------

  const onPointerDown = (e: FederatedPointerEvent) => {
    // Le clic droit est réservé au menu contextuel (géré par onContextMenu).
    if (e.button === 2) return
    const ecran = { x: e.global.x, y: e.global.y }
    const monde = ecranVersMonde(ecran, camera)
    setMenu(null)

    // Coordonnées GPS approximatives du point cliqué (HUD), à chaque clic.
    if (terrain) setCoordsGps(grilleVersGps(monde, terrain))

    if (e.shiftKey) {
      interactionRef.current = { mode: 'rotation', ecranDepart: ecran, cameraDepart: camera }
      return
    }

    // Mode flux (spec 12.11) : source puis destination.
    if (modeFlux) {
      const cible =
        elementSousCurseur(elementsTries, monde, ecran, camera) ??
        elementSousCurseur(trierParProfondeur(zones), monde, ecran, camera)
      if (cible) {
        if (fluxSourceId === null) {
          setFluxSource(cible.id)
        } else if (cible.id !== fluxSourceId) {
          onExtremitesFlux(fluxSourceId, cible.id)
          setModeFlux(false)
        }
      }
      return
    }

    if (outilArme && peutEditer) {
      // Ctrl/Cmd+clic sur un polygone/trait : pose le dernier point et termine.
      poserClic(monde, e.ctrlKey || e.metaKey)
      return
    }

    // Sélection rectangle avec Ctrl/Cmd depuis le fond (spec 12.2).
    const ctrl = e.ctrlKey || e.metaKey

    // 1. Poignées d'édition de la sélection courante (Alt+clic = suppression de sommet).
    if (selectionPrincipale && peutEditer) {
      const geometrie = geometrieAffichee(selectionPrincipale).geometrie
      const poignee = poigneeSousCurseur(geometrie, ecran, camera)
      if (poignee) {
        if (e.altKey && poignee.type === 'sommet') {
          const nouvelle = supprimerSommet(geometrie, poignee.index)
          if (nouvelle !== geometrie) {
            modifierElement.mutate({
              elementId: selectionPrincipale.id,
              data: { geometrie: nouvelle },
            })
          }
          return
        }
        interactionRef.current = {
          mode: 'poignee',
          elementId: selectionPrincipale.id,
          geometrieInitiale: geometrie,
          poignee,
        }
        return
      }
    }

    // 2. Éléments (avant), puis flux, puis zones (dessous). Un clic qui
    // sélectionne quelque chose retire le repère « + ».
    const cible = elementSousCurseur(elementsTries, monde, ecran, camera)
    if (cible) {
      setMarqueurMonde(null)
      if (ctrl) {
        toggleSelection(cible.id)
        return
      }
      setSelection([cible.id])
      if (peutEditer) {
        interactionRef.current = {
          mode: 'deplacement',
          elementId: cible.id,
          geometrieInitiale: geometrieAffichee(elementsParId.get(cible.id)!).geometrie,
          mondeDepart: monde,
        }
      }
      return
    }

    const fluxTouche = fluxSousCurseur(tracesFlux, ecran)
    if (fluxTouche) {
      setMarqueurMonde(null)
      setSelectionFlux(fluxTouche.id)
      return
    }

    const zoneTouchee = elementSousCurseur(trierParProfondeur(zones), monde, ecran, camera)
    if (zoneTouchee) {
      setMarqueurMonde(null)
      if (ctrl) {
        toggleSelection(zoneTouchee.id)
        return
      }
      setSelection([zoneTouchee.id])
      if (peutEditer) {
        interactionRef.current = {
          mode: 'deplacement',
          elementId: zoneTouchee.id,
          geometrieInitiale: zoneTouchee.geometrie,
          mondeDepart: monde,
        }
      }
      return
    }

    // 3. Fond : rectangle de sélection (Ctrl) ou pan. Aucun élément sélectionné :
    // on matérialise l'emplacement cliqué par un repère « + » discret.
    setSelection([])
    setSelectionFlux(null)
    if (ctrl) {
      interactionRef.current = { mode: 'rectangle', ecranDepart: ecran }
      setRectangleSelection({ a: ecran, b: ecran })
      return
    }
    setMarqueurMonde(monde)
    interactionRef.current = { mode: 'pan', ecranDepart: ecran, cameraDepart: camera }
  }

  const onPointerMove = (e: FederatedPointerEvent) => {
    const ecran = { x: e.global.x, y: e.global.y }
    const monde = ecranVersMonde(ecran, camera)
    if (outilArme || modeFlux) setCurseurMonde(monde)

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
        const delta = -(ecran.x - ecranDepart.x) * ROTATION_PAR_PIXEL
        setCamera(tournerAutourPoint(cameraDepart, ecranDepart, delta))
        return
      }
      case 'rectangle':
        setRectangleSelection({ a: interaction.ecranDepart, b: ecran })
        return
      case 'deplacement': {
        const accroche = accrocher(monde, contoursZonesPermacoles, altRef.current)
        const dx = arrondir(accroche.x - interaction.mondeDepart.x)
        const dy = arrondir(accroche.y - interaction.mondeDepart.y)
        setGeoTemporaire({
          id: interaction.elementId,
          geometrie: translater(interaction.geometrieInitiale, dx, dy),
        })
        return
      }
      case 'poignee': {
        const accroche = accrocher(monde, contoursZonesPermacoles, altRef.current)
        setGeoTemporaire({
          id: interaction.elementId,
          geometrie: appliquerPoignee(interaction.geometrieInitiale, interaction.poignee, accroche),
        })
        return
      }
    }
  }

  const onPointerUp = async () => {
    const interaction = interactionRef.current
    interactionRef.current = null
    if (!interaction) return
    if (interaction.mode === 'rectangle') {
      const rect = rectangleSelection
      setRectangleSelection(null)
      if (rect) {
        const [x1, x2] = [Math.min(rect.a.x, rect.b.x), Math.max(rect.a.x, rect.b.x)]
        const [y1, y2] = [Math.min(rect.a.y, rect.b.y), Math.max(rect.a.y, rect.b.y)]
        const ids = elementsTries
          .filter((el) => {
            const p = mondeVersEcran(pointReference(el.geometrie), camera)
            return p.x >= x1 && p.x <= x2 && p.y >= y1 && p.y <= y2
          })
          .map((el) => el.id)
        setSelection(ids)
      }
      return
    }
    if (interaction.mode === 'pan' || interaction.mode === 'rotation') return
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

  // Double-clic sur une arête : insertion de sommet (spec 12.8).
  const onPointerTap = (e: FederatedPointerEvent) => {
    if (e.detail !== 2 || !selectionPrincipale || !peutEditer) return
    const ecran = { x: e.global.x, y: e.global.y }
    const monde = ecranVersMonde(ecran, camera)
    const geometrie = selectionPrincipale.geometrie
    const arete = areteSousCurseur(geometrie, ecran, camera)
    if (arete !== null) {
      modifierElement.mutate({
        elementId: selectionPrincipale.id,
        data: { geometrie: ajouterSommet(geometrie, arete, monde) },
      })
    }
  }

  const onWheel = (e: FederatedWheelEvent) => {
    const facteur = e.deltaY < 0 ? 1.15 : 1 / 1.15
    setCamera(zoomerVersPoint(camera, { x: e.global.x, y: e.global.y }, facteur))
  }

  // Le point cliqué est-il dans l'emprise du terrain (contour de parcelle, ou
  // rectangle par défaut) ?
  const dansEmprise = (p: Point2D): boolean => {
    if (contourGrille) return pointDansPolygone(p, contourGrille)
    const { minX, maxX, minY, maxY } = emprise
    return p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY
  }

  // Clic droit dans l'emprise : menu contextuel. Sur un élément : copier /
  // perspectives ; sur terrain vide : coller à l'endroit cliqué.
  const onContextMenu = (e: ReactMouseEvent) => {
    e.preventDefault()
    const wrapper = wrapperRef.current
    if (!wrapper) return
    const rect = wrapper.getBoundingClientRect()
    const ecran = { x: e.clientX - rect.left, y: e.clientY - rect.top }
    const monde = ecranVersMonde(ecran, camera)
    if (!dansEmprise(monde)) {
      setMenu(null)
      return
    }
    const cible =
      elementSousCurseur(elementsTries, monde, ecran, camera) ??
      elementSousCurseur(trierParProfondeur(zones), monde, ecran, camera)
    if (cible) setSelection([cible.id])
    setMenu({ x: ecran.x, y: ecran.y, monde, elementId: cible ? cible.id : null })
  }

  // Colle le presse-papier centré sur `monde` (menu contextuel).
  const collerA = async (monde: Point2D) => {
    const presse = useUIStore.getState().pressePapier
    if (presse.length === 0) return
    const refs = presse.map((e) => pointReference(e.geometrie))
    const cx = refs.reduce((s, p) => s + p.x, 0) / refs.length
    const cy = refs.reduce((s, p) => s + p.y, 0) / refs.length
    const dx = arrondir(monde.x - cx)
    const dy = arrondir(monde.y - cy)
    const nouveauxIds: number[] = []
    for (const src of presse) {
      const cree = await creerElement.mutateAsync(proprietesCopie(src, dx, dy))
      nouveauxIds.push(cree.id)
    }
    setSelection(nouveauxIds)
  }

  // --- Couches de dessin ---------------------------------------------------

  const drawGrille = useCallback(
    (g: Graphics) => {
      g.clear()
      const coin = (x: number, y: number) => mondeVersEcran({ x, y }, camera)
      const { minX, maxX, minY, maxY } = emprise

      // Sol : polygone de la parcelle, ou rectangle d'emprise par défaut.
      const solMonde = contourGrille ?? [
        [minX, minY],
        [maxX, minY],
        [maxX, maxY],
        [minX, maxY],
      ]
      const solEcran = solMonde.map(([x, y]) => coin(x, y))
      g.moveTo(solEcran[0].x, solEcran[0].y)
      for (const p of solEcran.slice(1)) g.lineTo(p.x, p.y)
      g.closePath()
      g.fill(COULEUR_SOL)

      // Grille visuelle sur l'emprise, densité dégradée au dézoom (distincte de
      // la grille d'accrochage). Bornée pour éviter un excès de lignes.
      const pas = pasGrille
      if (pas > 0) {
        const x0 = Math.ceil(minX)
        const x1 = Math.floor(maxX)
        const y0 = Math.ceil(minY)
        const y1 = Math.floor(maxY)
        if ((x1 - x0) / pas <= 400 && (y1 - y0) / pas <= 400) {
          for (let i = x0; i <= x1; i += pas) {
            const a = coin(i, minY)
            const b = coin(i, maxY)
            g.moveTo(a.x, a.y)
            g.lineTo(b.x, b.y)
          }
          for (let j = y0; j <= y1; j += pas) {
            const a = coin(minX, j)
            const b = coin(maxX, j)
            g.moveTo(a.x, a.y)
            g.lineTo(b.x, b.y)
          }
          g.stroke({ width: 1, color: COULEUR_GRILLE })
        }
      }

      // Contour de la parcelle en trait marqué.
      if (contourGrille) {
        g.moveTo(solEcran[0].x, solEcran[0].y)
        for (const p of solEcran.slice(1)) g.lineTo(p.x, p.y)
        g.closePath()
        g.stroke({ width: 2, color: couleurZonePermacole(6) })
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [camera, palier, contourGrille, emprise.minX, emprise.maxX, emprise.minY, emprise.maxY],
  )

  // Cadre la caméra sur l'emprise du terrain, une fois par scénario (et à
  // nouveau quand le contour devient disponible).
  const cleCadrageRef = useRef<string>('')
  useEffect(() => {
    const wrapper = wrapperRef.current
    if (!wrapper) return
    const cle = `${scenario.id}:${contourGrille ? 'parcelle' : 'defaut'}`
    if (cleCadrageRef.current === cle) return
    const largeur = wrapper.clientWidth
    const hauteur = wrapper.clientHeight
    if (!largeur || !hauteur) return
    const pts = (contourGrille ?? [
      [emprise.minX, emprise.minY],
      [emprise.maxX, emprise.minY],
      [emprise.maxX, emprise.maxY],
      [emprise.minX, emprise.maxY],
    ]).map(([x, y]) => ({ x, y }))
    setCamera(cadrer(pts, largeur, hauteur))
    cleCadrageRef.current = cle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenario.id, contourGrille, emprise.minX, emprise.maxX, emprise.minY, emprise.maxY, setCamera])

  const drawZones = useCallback(
    (g: Graphics) => {
      g.clear()
      for (const zone of zonesPermacoles) {
        const numero = zone.attributs?.numero_zone != null ? Number(zone.attributs.numero_zone) : null
        dessinerZone(g, geometrieAffichee(zone).geometrie, false, numero, camera, selectionIds.includes(zone.id))
      }
      for (const zone of zonesFonctionnelles) {
        dessinerZone(g, geometrieAffichee(zone).geometrie, true, null, camera, selectionIds.includes(zone.id))
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scenario.elements, camera, selectionIds, geoTemporaire, vueGeometrie],
  )

  const drawFlux = useCallback(
    (g: Graphics) => {
      g.clear()
      for (const { flux, trace } of tracesFlux) {
        dessinerFleche(g, trace, COULEUR_FLUX, flux.id === selectionFluxId)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scenario.flux, scenario.elements, camera, selectionFluxId, palier, geoTemporaire],
  )

  const drawBadges = useCallback(
    (g: Graphics) => {
      g.clear()
      if (palier > 2) return // les badges disparaissent aux paliers lecture seule (spec 12.6)
      for (const id of idsAvecSignalement) {
        const element = id != null ? elementsParId.get(id) : null
        if (!element || !element.visible) continue
        const p = mondeVersEcran(pointReference(geometrieAffichee(element).geometrie), camera)
        dessinerBadge(g, { x: p.x + 14, y: p.y - 16 })
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [signalements, scenario.elements, camera, palier, vueGeometrie],
  )

  const drawPoignees = useCallback(
    (g: Graphics) => {
      g.clear()
      if (!selectionPrincipale || !peutEditer) return
      const geometrie =
        geoTemporaire?.id === selectionPrincipale.id
          ? geoTemporaire.geometrie
          : selectionPrincipale.geometrie
      for (const { position } of poigneesPour(geometrie)) {
        const p = mondeVersEcran(position, camera)
        g.circle(p.x, p.y, 6)
        g.fill(0xfdfbf5)
        g.stroke({ width: 2, color: COULEUR_SELECTION })
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectionPrincipale, geoTemporaire, camera, peutEditer],
  )

  const geometrieEnCoursDePose = (): Geometrie | null => {
    if (!outilArme || !curseurMonde) return null
    const type = typesParSlug.get(outilArme.type)
    switch (outilArme.primitive) {
      case 'point':
        return null
      case 'cercle':
      case 'ellipse': {
        if (traceEnCours.length === 0) return null
        const [cx, cy] = traceEnCours[0]
        const dx = curseurMonde.x - cx
        const dy = curseurMonde.y - cy
        const rayon = Math.max(0.15, Math.hypot(dx, dy))
        return outilArme.primitive === 'cercle'
          ? { type: 'cercle', centre_x: cx, centre_y: cy, rayon }
          : {
              type: 'ellipse',
              centre_x: cx,
              centre_y: cy,
              rayon_x: rayon,
              rayon_y: rayon * 0.6,
              rotation: Math.atan2(dy, dx),
            }
      }
      case 'polygone': {
        if (type?.pose_rectangulaire) {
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
        return {
          type: 'ligne',
          points: [...traceEnCours, [curseurMonde.x, curseurMonde.y]],
          mode: 'angulaire',
        }
      }
    }
  }

  const drawApercu = useCallback(
    (g: Graphics) => {
      g.clear()
      // Lien source -> curseur en mode flux.
      if (modeFlux && fluxSourceId !== null && curseurMonde) {
        const source = elementsParId.get(fluxSourceId)
        if (source) {
          dessinerFleche(
            g,
            [
              mondeVersEcran(pointReference(source.geometrie), camera),
              mondeVersEcran(curseurMonde, camera),
            ],
            COULEUR_FLUX,
            true,
          )
        }
        return
      }
      if (!outilArme || !curseurMonde) return
      const couleur = iconeDuType(typesParSlug.get(outilArme.type)).couleur
      const geo = geometrieEnCoursDePose()
      if (outilArme.primitive === 'point' || (!geo && traceEnCours.length === 0)) {
        const p = mondeVersEcran(curseurMonde, camera)
        g.circle(p.x, p.y, outilArme.primitive === 'point' ? 9 * Math.sqrt(camera.zoom) : 4)
        g.fill({ color: couleur, alpha: 0.55 })
        return
      }
      if (!geo) {
        // Polygone libre avec un seul point posé : on fixe déjà ce point et on
        // trace le segment vers le curseur (le remplissage attend 3 points).
        const chaine = [...traceEnCours, [curseurMonde.x, curseurMonde.y] as [number, number]].map(
          ([x, y]) => mondeVersEcran({ x, y }, camera),
        )
        tracerPolyligne(g, chaine)
        g.stroke({ width: 2, color: couleur })
        for (const [x, y] of traceEnCours) {
          const p = mondeVersEcran({ x, y }, camera)
          g.circle(p.x, p.y, 3.5)
          g.fill(couleur)
        }
        return
      }
      if (geo.type === 'ligne') {
        const points = geo.points.map(([x, y]) => mondeVersEcran({ x, y }, camera))
        tracerPolyligne(g, points)
        g.stroke({ width: 2, color: couleur })
        for (const [x, y] of traceEnCours) {
          const p = mondeVersEcran({ x, y }, camera)
          g.circle(p.x, p.y, 3.5)
          g.fill(couleur)
        }
        return
      }
      const contour =
        geo.type === 'cercle'
          ? projeterCercle({ x: geo.centre_x, y: geo.centre_y }, geo.rayon, camera)
          : geo.type === 'ellipse'
            ? projeterEllipse({ x: geo.centre_x, y: geo.centre_y }, geo.rayon_x, geo.rayon_y, geo.rotation ?? 0, camera)
            : geo.type === 'polygone'
              ? ((geo.rayon_angles ?? 0) > 0
                  ? contourPolygoneArrondi(geo.points, geo.rayon_angles ?? 0)
                  : geo.points.map(([x, y]) => ({ x, y }))
                ).map((p) => mondeVersEcran(p, camera))
              : []
      tracerPolyligne(g, contour, true)
      g.fill({ color: couleur, alpha: 0.3 })
      g.stroke({ width: 1.5, color: couleur })
      for (const [x, y] of traceEnCours) {
        const p = mondeVersEcran({ x, y }, camera)
        g.circle(p.x, p.y, 3.5)
        g.fill(couleur)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [outilArme, curseurMonde, traceEnCours, camera, modeFlux, fluxSourceId],
  )

  const drawRectangle = useCallback(
    (g: Graphics) => {
      g.clear()
      if (!rectangleSelection) return
      const { a, b } = rectangleSelection
      g.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y))
      g.fill({ color: COULEUR_SELECTION, alpha: 0.08 })
      g.stroke({ width: 1, color: COULEUR_SELECTION })
    },
    [rectangleSelection],
  )

  // Repère « + » discret sur le point cliqué en terrain vide (suit pan/zoom).
  const drawMarqueur = useCallback(
    (g: Graphics) => {
      g.clear()
      if (!marqueurMonde) return
      const p = mondeVersEcran(marqueurMonde, camera)
      const r = 7
      g.moveTo(p.x - r, p.y)
      g.lineTo(p.x + r, p.y)
      g.moveTo(p.x, p.y - r)
      g.lineTo(p.x, p.y + r)
      g.stroke({ width: 1.5, color: COULEUR_SELECTION, alpha: 0.7 })
    },
    [marqueurMonde, camera],
  )

  // Étiquette de mesure temps réel (pose et édition par poignée).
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

  // Annotations de l'élément visé par le menu contextuel (bascule affichage).
  const annotationsMenu =
    menu?.elementId != null
      ? scenario.annotations.filter((a) => a.element_id === menu.elementId)
      : []

  // Numéro de zone toujours affiché en texte, jamais porté par la seule couleur (spec 13.4).
  const etiquettesZones = zones.map((zone) => {
    const p = mondeVersEcran(pointReference(geometrieAffichee(zone).geometrie), camera)
    const fonctionnelle = typesParSlug.get(zone.type_catalogue)?.est_zone === 'fonctionnelle'
    const numero = zone.attributs?.numero_zone
    const texte = fonctionnelle
      ? (zone.nom ?? String(zone.attributs?.fonction ?? 'zone'))
      : `Z${numero != null ? Number(numero).toLocaleString('fr-FR') : '?'}`
    return { id: zone.id, texte, x: p.x, y: p.y, fonctionnelle }
  })

  const curseur = majEnfoncee
    ? undefined
    : outilArme || modeFlux
      ? 'crosshair'
      : peutEditer
        ? 'grab'
        : 'default'

  return (
    <div
      ref={wrapperRef}
      className={`canvas-wrapper${majEnfoncee ? ' rotation-vue' : ''}`}
      style={majEnfoncee ? undefined : { cursor: curseur }}
      onContextMenu={onContextMenu}
    >
      <Application resizeTo={wrapperRef} background={COULEUR_FOND} antialias>
        <pixiContainer
          eventMode="static"
          hitArea={HIT_AREA}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerUpOutside={onPointerUp}
          onPointerTap={onPointerTap}
          onWheel={onWheel}
        >
          <pixiGraphics draw={drawGrille} eventMode="none" />
          <pixiGraphics draw={drawZones} eventMode="none" />
          {etiquettesZones.map((e) =>
            createElement('pixiText', {
              key: `zone-${e.id}`,
              text: e.texte,
              x: e.x,
              y: e.y,
              anchor: 0.5,
              style: e.fonctionnelle
                ? { ...STYLE_ZONE, fill: 0x3d5266, fontStyle: 'italic' }
                : { ...STYLE_ZONE, fill: couleurZonePermacole(6) },
              eventMode: 'none',
            }),
          )}
          {elementsTries.map((element) => {
            const original = elementsParId.get(element.id)!
            const { geometrie, repli } = geometrieAffichee(original)
            return (
              <ElementSprite
                key={element.id}
                element={original}
                geometrie={geometrie}
                icone={iconeDuType(typesParSlug.get(element.type_catalogue))}
                camera={camera}
                selectionnee={selectionIds.includes(element.id)}
                traitEsquisse={vueTerrain && repli}
                reduitEnPoint={formeReduiteEnPoint(palier, false)}
                avecSprite={palier === 1}
              />
            )
          })}
          <pixiGraphics draw={drawFlux} eventMode="none" />
          <pixiGraphics draw={drawBadges} eventMode="none" />
          <pixiGraphics draw={drawPoignees} eventMode="none" />
          <pixiGraphics draw={drawApercu} eventMode="none" />
          <pixiGraphics draw={drawRectangle} eventMode="none" />
          <pixiGraphics draw={drawMarqueur} eventMode="none" />
          {etiquetteMesure &&
            createElement('pixiText', {
              text: etiquetteMesure.texte,
              x: etiquetteMesure.x,
              y: etiquetteMesure.y,
              style: STYLE_MESURE,
              eventMode: 'none',
            })}
        </pixiContainer>
      </Application>
      {!peutEditer && (
        <div className="canvas-bandeau">
          {vueTerrain
            ? 'Vue vérifié terrain — lecture seule (l’édition porte sur l’esquisse)'
            : 'Niveau de zoom éloigné — lecture seule'}
        </div>
      )}
      {modeFlux && (
        <div className="canvas-bandeau flux">
          {fluxSourceId === null
            ? 'Créer un flux : cliquez l’élément source'
            : 'Cliquez l’élément destination'}
        </div>
      )}
      <AnnotationsCouche
        annotations={scenario.annotations}
        elementsParId={elementsParId}
        camera={camera}
        onModifier={(annotationId, data) => modifierAnnotation.mutate({ annotationId, data })}
        onSupprimer={(annotationId) => supprimerAnnotation.mutate(annotationId)}
      />
      {pasGrille > 0 && (
        <EchelleCarre
          zoom={camera.zoom}
          pas={pasGrille}
          tailleCelluleM={tailleCelluleM}
          unites={unites}
        />
      )}
      <BoussoleNord camera={camera} rotationTerrainDeg={terrain?.rotation_deg ?? 0} />
      {coordsGps && (
        <div className="coords-gps" title="Coordonnées GPS approximatives du dernier clic">
          <span className="coords-gps-icone">⌖</span> {formatterGps(coordsGps)}
        </div>
      )}
      {menu && (
        <MenuElement
          x={menu.x}
          y={menu.y}
          elementId={menu.elementId}
          perspectives={scenario.perspectives}
          pressePapierVide={pressePapierVide}
          onCopier={() => {
            const el = scenario.elements.find((e) => e.id === menu.elementId)
            if (el) useUIStore.getState().copier([el])
          }}
          onColler={() => collerA(menu.monde)}
          onAnnoter={() => {
            if (menu.elementId != null) creerAnnotation.mutate({ elementId: menu.elementId })
          }}
          aAnnotation={annotationsMenu.length > 0}
          annotationAffichee={annotationsMenu.some((a) => a.visible)}
          onBasculerAnnotation={() => {
            const cible = !annotationsMenu.some((a) => a.visible)
            for (const a of annotationsMenu) {
              if (a.visible !== cible)
                modifierAnnotation.mutate({ annotationId: a.id, data: { visible: cible } })
            }
          }}
          onAjouter={(perspectiveId) =>
            menu.elementId != null &&
            ajouterElementPerspective.mutate({ perspectiveId, elementId: menu.elementId })
          }
          onRetirer={(perspectiveId) =>
            menu.elementId != null &&
            retirerElementPerspective.mutate({ perspectiveId, elementId: menu.elementId })
          }
          onFermer={() => setMenu(null)}
        />
      )}
    </div>
  )
}
