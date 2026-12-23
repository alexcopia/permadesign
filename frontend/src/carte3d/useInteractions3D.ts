// Interactions pointeur de la carte 3D : mêmes gestes qu'en 2D —
// sélection (Ctrl = bascule, Ctrl+glisser depuis le fond = rectangle),
// déplacement, poignées (Alt+clic = suppression de sommet, double-clic sur une
// arête = ajout), pose outil armé avec aperçu et accrochage (Alt = dérogation),
// mode flux, menu contextuel, fiche au survol, raccourcis clavier, double-clic
// de recentrage, coordonnées GPS + altitude du point cliqué.
//
// Le pointeur est posé sur le relief (pointeur3d.ts), puis la logique 2D
// s'applique telle quelle en coordonnées de grille : usePose, accrocher,
// hitTest (avec un projecteur 3D), useActionsCanvas, MenuContextuelCanvas. Le
// code du canvas 2D n'est pas modifié.
//
// Navigation : un appui qui n'est pas consommé par une interaction (fond, Maj,
// bouton du milieu) est laissé aux contrôles de caméra (glisser = déplacer).

import type { CameraControls } from '@react-three/drei'
import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react'
import { type Camera, Vector3 } from 'three'

import type {
  Catalogue,
  ElementScenario,
  FluxScenario,
  Geometrie,
  ReliefTerrain,
  ScenarioDetail,
  Terrain,
  TypeCatalogue,
} from '../api/client'
import { traceEchange } from '../utils/echanges'
import { ZONE_SOL } from '../utils/sols'
import { estTerritoire } from '../utils/territoire'
import { trierParEtendue } from '../canvas/depthSort'
import { anneaux, contourMonde, ajouterSommet, arrondir, pointReference, pointsAffichage, supprimerSommet, translater } from '../canvas/geometrieUtils'
import {
  appliquerPoignee,
  areteSousCurseur,
  elementSousCurseur,
  fluxSousCurseur,
  type Poignee,
  poigneeSousCurseur,
  type Projecteur,
} from '../canvas/hitTest'
import type { CibleMenu } from '../canvas/MenuContextuelCanvas'
import type { Point2D } from '../canvas/projection'
import { ACCROCHAGE_TERRAIN, accrochageTerritoire, accrocher } from '../canvas/snapping'
import { useActionsCanvas } from '../canvas/useActionsCanvas'
import { usePose } from '../canvas/usePose'
import { useRaccourcisClavier, useTouchesModificatrices } from '../canvas/useRaccourcisClavier'
import { useHistorique } from '../state/historique'
import { useUIStore } from '../state/uiStore'
import { grilleVersGps } from '../utils/geo'
import { cadrerSurPoints } from './camera'
import { ecranVersSol, projecteur3D, type TailleEcran } from './pointeur3d'
import { altitudeGrille, grilleVersScene, type RepereScene } from './relief'

type Interaction =
  | { mode: 'rectangle'; ecranDepart: Point2D }
  | { mode: 'deplacement'; elementId: number; geometrieInitiale: Geometrie; mondeDepart: Point2D }
  | { mode: 'poignee'; elementId: number; geometrieInitiale: Geometrie; poignee: Poignee }

// L'échelle varie avec la profondeur : ordre de grandeur, pour l'accrochage.
const PX_PAR_CELLULE_3D = 40

export interface GeometrieTemporaire {
  id: number
  geometrie: Geometrie
}

interface Options {
  scenario: ScenarioDetail
  catalogue: Catalogue
  terrain: Terrain | undefined
  relief: ReliefTerrain | null
  rs: RepereScene | null
  wrapperRef: RefObject<HTMLDivElement | null>
  cameraRef: RefObject<Camera | null>
  controlsRef: RefObject<CameraControls | null>
  taille: TailleEcran
  // Faux en mode viewer / sans le verrou d'édition : lecture seule.
  editable: boolean
  onExtremitesFlux: (sourceId: number, destinationId: number) => void
  cadrerTerrain: () => void
}

// Tracé d'un flux (grille) : le long du chemin rattaché, sinon entre les
// points de référence de la source et de la destination.
export function traceFlux(
  flux: FluxScenario,
  elementsParId: Map<number, ElementScenario>,
  territoire = false,
): Point2D[] {
  const chemin = flux.chemin_id != null ? elementsParId.get(flux.chemin_id) : null
  if (chemin && chemin.geometrie.type === 'ligne') {
    return pointsAffichage(chemin.geometrie).map(([x, y]) => ({ x, y }))
  }
  const source = elementsParId.get(flux.source_id)
  const destination = elementsParId.get(flux.destination_id)
  if (source && destination && territoire) return traceEchange(source, destination)
  return source && destination ? [pointReference(source.geometrie), pointReference(destination.geometrie)] : []
}

export function useInteractions3D({
  scenario,
  catalogue,
  terrain,
  relief,
  rs,
  wrapperRef,
  cameraRef,
  controlsRef,
  taille,
  editable,
  onExtremitesFlux,
  cadrerTerrain,
}: Options) {
  const selectionIds = useUIStore((s) => s.selectionIds)
  const setSelection = useUIStore((s) => s.setSelection)
  const toggleSelection = useUIStore((s) => s.toggleSelection)
  const setSelectionFlux = useUIStore((s) => s.setSelectionFlux)
  const modeFlux = useUIStore((s) => s.modeFlux)
  const fluxSourceId = useUIStore((s) => s.fluxSourceId)
  const setFluxSource = useUIStore((s) => s.setFluxSource)
  const setModeFlux = useUIStore((s) => s.setModeFlux)
  const vueTerrain = useUIStore((s) => s.vueGeometrie) === 'terrain'
  const survolActif = useUIStore((s) => s.ficheSurvol || s.panneauxMasques)

  const actions = useActionsCanvas(scenario, editable)
  const { annuler, refaire } = useHistorique(scenario.id)
  const { altRef } = useTouchesModificatrices()
  const interactionRef = useRef<Interaction | null>(null)

  const [geoTemporaire, setGeoTemporaire] = useState<GeometrieTemporaire | null>(null)
  const [curseurMonde, setCurseurMonde] = useState<Point2D | null>(null)
  const [rectangle, setRectangle] = useState<{ a: Point2D; b: Point2D } | null>(null)
  const [survol, setSurvol] = useState<{ element: ElementScenario; x: number; y: number } | null>(null)
  const [menu, setMenu] = useState<CibleMenu | null>(null)
  const [pointClique, setPointClique] = useState<{ lat: number; lon: number; altitude: number | null } | null>(null)

  useEffect(() => {
    setPointClique(null)
    setMenu(null)
  }, [scenario.id])

  // L'édition porte sur l'esquisse (pas en vue terrain), avec le verrou.
  const peutEditer = editable && !vueTerrain
  const tailleCelluleM = terrain?.taille_cellule_m ?? 0.4

  // --- Données -------------------------------------------------------------

  const typesParSlug = new Map<string, TypeCatalogue>(catalogue.types.map((t) => [t.slug, t]))
  const estZone = (e: ElementScenario) => typesParSlug.get(e.type_catalogue)?.est_zone != null
  const elementsParId = new Map(scenario.elements.map((e) => [e.id, e]))
  const geometrieAffichee = (e: ElementScenario): Geometrie => {
    if (geoTemporaire?.id === e.id) return geoTemporaire.geometrie
    if (vueTerrain && e.derniere_capture) return e.derniere_capture.geometrie
    return e.geometrie
  }
  const visibles = scenario.elements
    .filter((e) => e.visible)
    .map((e) => ({ ...e, geometrie: geometrieAffichee(e) }))
  const contoursAccrochage = scenario.elements
    .filter((e) => e.visible && !['', 'fonctionnelle'].includes(typesParSlug.get(e.type_catalogue)?.est_zone ?? ''))
    .map((z) => z.geometrie)
    .filter((g): g is Extract<Geometrie, { type: 'polygone' }> => g.type === 'polygone')
    .flatMap(anneaux)

  const territoire = estTerritoire(terrain)
  const accrochage = territoire ? accrochageTerritoire(PX_PAR_CELLULE_3D) : ACCROCHAGE_TERRAIN

  const selectionPrincipale = selectionIds.length === 1 ? (elementsParId.get(selectionIds[0]) ?? null) : null

  const remodelable =
    selectionPrincipale !== null && peutEditer && actions.peutModifier(selectionPrincipale)

  const { outilArme, traceEnCours, poserClic, terminerTrace } = usePose({
    typesParSlug,
    contoursAccrochage,
    altRef,
    creer: actions.creer,
    projeter: (p) => projecteur()(p),
    accrochage,
  })

  // --- Pointeur ------------------------------------------------------------

  const ecranDe = (e: { clientX: number; clientY: number }): Point2D => {
    const rect = wrapperRef.current?.getBoundingClientRect()
    return rect ? { x: e.clientX - rect.left, y: e.clientY - rect.top } : { x: 0, y: 0 }
  }
  const sol = (ecran: Point2D) => {
    const camera = cameraRef.current
    return camera && rs ? ecranVersSol(camera, ecran, taille, relief, rs) : null
  }
  const projecteur = (): Projecteur => {
    const camera = cameraRef.current
    return camera && rs ? projecteur3D(camera, taille, relief, rs) : () => ({ x: -1e6, y: -1e6 })
  }

  // Éléments au premier plan d'abord (plus proches de la caméra), puis zones, sols
  // en tête : elementSousCurseur teste du dernier au premier.
  const candidats = () => {
    const camera = cameraRef.current
    const distanceCamera = (e: ElementScenario) => {
      if (!camera || !rs) return 0
      const s = grilleVersScene(pointReference(e.geometrie), relief, rs)
      return camera.position.distanceTo(new Vector3(s.x, s.y, s.z))
    }
    const tri = (liste: ElementScenario[]) =>
      liste.map((e) => ({ e, d: distanceCamera(e) })).sort((a, b) => b.d - a.d).map((x) => x.e)
    const estSol = (e: ElementScenario) => e.type_catalogue === ZONE_SOL
    const estContexte = (e: ElementScenario) =>
      ['terrain', 'pole', 'secteur'].includes(typesParSlug.get(e.type_catalogue)?.est_zone ?? '')
    return {
      elements: tri(visibles.filter((e) => !estZone(e))),
      zones: [
        ...trierParEtendue(visibles.filter(estContexte)),
        ...tri(visibles.filter((e) => estZone(e) && !estSol(e) && !estContexte(e))),
        ...trierParEtendue(visibles.filter(estSol)),
      ],
    }
  }
  const elementOuZoneSous = (monde: Point2D, ecran: Point2D, projeter: Projecteur) => {
    const { elements, zones } = candidats()
    return (
      elementSousCurseur(elements, monde, ecran, projeter, tailleCelluleM) ??
      elementSousCurseur(zones, monde, ecran, projeter)
    )
  }
  const tracesFluxEcran = (projeter: Projecteur) =>
    scenario.flux
      .filter((f) => f.visible)
      .map((flux) => ({ flux, trace: traceFlux(flux, elementsParId, territoire).map(projeter) }))

  // Consomme l'appui : les contrôles de caméra ne le reçoivent pas.
  const consommer = (e: ReactPointerEvent) => {
    e.stopPropagation()
    e.preventDefault()
  }

  const onPointerDownCapture = (e: ReactPointerEvent<HTMLDivElement>) => {
    // Seul le canvas porte les interactions (pas les boutons du HUD).
    if (!(e.target instanceof HTMLCanvasElement)) return
    setMenu(null)
    // Clic droit (menu), molette ou Maj (rotation) : navigation.
    if (e.button !== 0 || e.shiftKey) return
    const actif = document.activeElement
    if (actif instanceof HTMLElement && (actif.tagName === 'INPUT' || actif.tagName === 'TEXTAREA')) actif.blur()

    const ecran = ecranDe(e)
    const point = sol(ecran)
    if (!point) return
    const { monde } = point
    const projeter = projecteur()
    if (terrain) {
      setPointClique({ ...grilleVersGps(monde, terrain), altitude: altitudeGrille(relief, terrain, monde) })
    }

    if (modeFlux) {
      const cible = elementOuZoneSous(monde, ecran, projeter)
      if (cible?.provenance) {
        consommer(e)
        useUIStore.getState().afficherBulle('Un flux relie des éléments de cette carte', monde)
      } else if (cible) {
        consommer(e)
        if (fluxSourceId === null) setFluxSource(cible.id)
        else if (cible.id !== fluxSourceId) {
          onExtremitesFlux(fluxSourceId, cible.id)
          setModeFlux(false)
        }
      }
      return
    }

    if (outilArme && peutEditer && actions.peutModifier({ type_catalogue: outilArme.type })) {
      consommer(e)
      poserClic(monde, e.ctrlKey || e.metaKey)
      return
    }

    const ctrl = e.ctrlKey || e.metaKey

    // 1. Poignées de la sélection courante (Alt+clic = suppression de sommet).
    if (selectionPrincipale && remodelable) {
      const geometrie = geometrieAffichee(selectionPrincipale)
      const poignee = poigneeSousCurseur(geometrie, ecran, projeter)
      if (poignee) {
        consommer(e)
        if (e.altKey && poignee.type === 'sommet') {
          const nouvelle = supprimerSommet(geometrie, poignee.index)
          if (nouvelle !== geometrie) {
            actions.modifierGeometrie(selectionPrincipale.id, geometrie, nouvelle, 'Suppression de sommet')
          }
          return
        }
        interactionRef.current = { mode: 'poignee', elementId: selectionPrincipale.id, geometrieInitiale: geometrie, poignee }
        return
      }
    }

    // 2. Flux, puis éléments, puis zones.
    const fluxTouche = fluxSousCurseur(tracesFluxEcran(projeter), ecran)
    if (fluxTouche) {
      consommer(e)
      setSelectionFlux(fluxTouche.id)
      return
    }
    const cible = elementOuZoneSous(monde, ecran, projeter)
    if (cible) {
      consommer(e)
      if (ctrl) {
        toggleSelection(cible.id)
        return
      }
      setSelection([cible.id])
      if (peutEditer && actions.peutModifier(cible)) {
        interactionRef.current = {
          mode: 'deplacement',
          elementId: cible.id,
          geometrieInitiale: geometrieAffichee(elementsParId.get(cible.id)!),
          mondeDepart: monde,
        }
      }
      return
    }

    // 3. Fond : rectangle de sélection (Ctrl), sinon déplacement de la vue.
    setSelection([])
    setSelectionFlux(null)
    if (ctrl) {
      consommer(e)
      interactionRef.current = { mode: 'rectangle', ecranDepart: ecran }
      setRectangle({ a: ecran, b: ecran })
    }
  }

  // Suivi du pointeur pendant une interaction (hors du canvas compris).
  const suivre = (e: PointerEvent | ReactPointerEvent) => {
    const ecran = ecranDe(e)
    const interaction = interactionRef.current
    if (!interaction) {
      // Survol : aperçu de pose / flux, fiche d'information.
      if (outilArme || modeFlux) setCurseurMonde(sol(ecran)?.monde ?? null)
      if (survolActif && !outilArme && !modeFlux && e.buttons === 0) {
        const point = sol(ecran)
        const cible = point ? elementOuZoneSous(point.monde, ecran, projecteur()) : null
        setSurvol(cible ? { element: cible, x: ecran.x, y: ecran.y } : null)
      } else if (survol) setSurvol(null)
      return
    }
    if (interaction.mode === 'rectangle') {
      setRectangle({ a: interaction.ecranDepart, b: ecran })
      return
    }
    const point = sol(ecran)
    if (!point) return
    const accroche = accrocher(point.monde, contoursAccrochage, altRef.current, accrochage)
    if (interaction.mode === 'deplacement') {
      const dx = arrondir(accroche.x - interaction.mondeDepart.x)
      const dy = arrondir(accroche.y - interaction.mondeDepart.y)
      setGeoTemporaire({ id: interaction.elementId, geometrie: translater(interaction.geometrieInitiale, dx, dy) })
    } else {
      setGeoTemporaire({
        id: interaction.elementId,
        geometrie: appliquerPoignee(interaction.geometrieInitiale, interaction.poignee, accroche),
      })
    }
  }

  const terminer = async () => {
    const interaction = interactionRef.current
    interactionRef.current = null
    if (!interaction) return
    if (interaction.mode === 'rectangle') {
      const rect = rectangle
      setRectangle(null)
      if (!rect) return
      const [x1, x2] = [Math.min(rect.a.x, rect.b.x), Math.max(rect.a.x, rect.b.x)]
      const [y1, y2] = [Math.min(rect.a.y, rect.b.y), Math.max(rect.a.y, rect.b.y)]
      const projeter = projecteur()
      setSelection(
        visibles
          .filter((el) => !estZone(el) && !el.provenance)
          .filter((el) => {
            const p = projeter(pointReference(el.geometrie))
            return p.x >= x1 && p.x <= x2 && p.y >= y1 && p.y <= y2
          })
          .map((el) => el.id),
      )
      return
    }
    if (geoTemporaire && geoTemporaire.id === interaction.elementId) {
      try {
        await actions.validerGeometrie(
          interaction.elementId,
          interaction.geometrieInitiale,
          geoTemporaire.geometrie,
          interaction.mode === 'poignee' ? 'Édition de géométrie' : 'Déplacement',
        )
      } finally {
        setGeoTemporaire(null)
      }
    }
  }

  // Écoute globale pendant une interaction : la référence la plus récente des
  // gestionnaires est lue à chaque événement.
  const gestionnaires = useRef({ suivre, terminer })
  useEffect(() => {
    gestionnaires.current = { suivre, terminer }
  })
  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (interactionRef.current) gestionnaires.current.suivre(e)
    }
    const up = () => {
      if (interactionRef.current) void gestionnaires.current.terminer()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
  }, [])

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!interactionRef.current && e.target instanceof HTMLCanvasElement) suivre(e)
  }

  // Double-clic : ajout de sommet sur une arête de la sélection (en édition),
  // sinon recentrage animé de la vue sur le point.
  const onDoubleClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!(e.target instanceof HTMLCanvasElement)) return
    const ecran = ecranDe(e)
    const point = sol(ecran)
    if (!point) return
    if (selectionPrincipale && remodelable && !outilArme) {
      const geometrie = selectionPrincipale.geometrie
      const arete = areteSousCurseur(geometrie, ecran, projecteur())
      if (arete !== null) {
        actions.modifierGeometrie(selectionPrincipale.id, geometrie, ajouterSommet(geometrie, arete, point.monde), 'Ajout de sommet')
        return
      }
    }
    if (!outilArme) void controlsRef.current?.moveTo(point.scene.x, point.scene.y, point.scene.z, true)
  }

  // Clic droit : menu contextuel sur un élément, un flux ou le terrain vide.
  const onContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault()
    if (!(e.target instanceof HTMLCanvasElement)) return
    const ecran = ecranDe(e)
    const point = sol(ecran)
    if (!point) {
      setMenu(null)
      return
    }
    const projeter = projecteur()
    const fluxTouche = fluxSousCurseur(tracesFluxEcran(projeter), ecran)
    if (fluxTouche) {
      setSelectionFlux(fluxTouche.id)
      setMenu({ x: ecran.x, y: ecran.y, monde: point.monde, elementId: null, fluxId: fluxTouche.id })
      return
    }
    const cible = elementOuZoneSous(point.monde, ecran, projeter)
    if (cible) setSelection([cible.id])
    setMenu({ x: ecran.x, y: ecran.y, monde: point.monde, elementId: cible?.id ?? null, fluxId: null })
  }

  // --- Clavier (mêmes raccourcis qu'en 2D) ----------------------------------

  const cadrerSur = (geometrie: Geometrie) => {
    if (!rs) return
    cadrerSurPoints(controlsRef.current, contourMonde(geometrie).map((p) => grilleVersScene(p, relief, rs)), true)
  }
  useRaccourcisClavier({
    peutEditer,
    peutSupprimer: editable,
    annuler: () => void annuler(),
    refaire: () => void refaire(),
    copier: actions.copierSelection,
    coller: () => void actions.collerPressePapier(),
    zoomer: (facteur) => {
      const c = controlsRef.current
      if (c) void c.dollyTo(c.distance / facteur, true)
    },
    ajusterAuTerrain: cadrerTerrain,
    ajusterSurSelection: () => {
      const ids = useUIStore.getState().selectionIds
      const el = scenario.elements.find((x) => x.id === ids[ids.length - 1])
      if (el) cadrerSur(el.geometrie)
      return el != null
    },
    centrerSurZoneZero: () => {
      const zone = scenario.elements
        .filter((e) => e.attributs?.numero_zone != null && e.visible)
        .sort((a, b) => Number(a.attributs.numero_zone) - Number(b.attributs.numero_zone))[0]
      if (zone) cadrerSur(zone.geometrie)
    },
    terminerTrace,
    echapper: () => {
      useUIStore.getState().desarmerOutil()
      setSelection([])
      setSelectionFlux(null)
      setModeFlux(false)
    },
    supprimerSelection: () => {
      const fluxSelectionne = useUIStore.getState().selectionFluxId
      if (fluxSelectionne != null) {
        actions.supprimerUnFlux(fluxSelectionne)
        setSelectionFlux(null)
      } else {
        // Refusée, la sélection reste : sa fiche dit que faire.
        if (actions.supprimer(useUIStore.getState().selectionIds)) setSelection([])
      }
    },
  })

  return {
    actions,
    projecteur,
    peutEditer,
    remodelable,
    selectionPrincipale: selectionPrincipale ? { ...selectionPrincipale, geometrie: geometrieAffichee(selectionPrincipale) } : null,
    outilArme,
    traceEnCours,
    curseurMonde,
    geoTemporaire,
    rectangle,
    survol,
    menu,
    setMenu,
    pointClique,
    tailleCelluleM,
    typesParSlug,
    gestionnaires: { onPointerDownCapture, onPointerMove, onDoubleClick, onContextMenu, onPointerLeave: () => setSurvol(null) },
  }
}
