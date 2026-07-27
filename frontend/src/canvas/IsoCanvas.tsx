import { Application, extend } from '@pixi/react'
import html2canvas from 'html2canvas'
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

import {
  api,
  type Catalogue,
  type ElementCreate,
  type ElementScenario,
  type Geometrie,
  type ScenarioDetail,
  type SignalementScenario,
  type TypeCatalogue,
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
  useSupprimerFlux,
  useTerrain,
} from '../api/hooks'
import {
  commandeCreation,
  commandeModif,
  commandeSuppression,
  useHistorique,
  useHistoriqueStore,
} from '../state/historique'
import { useUIStore } from '../state/uiStore'
import { trierParProfondeur } from './depthSort'
import {
  dessinerBadge,
  dessinerFleche,
  dessinerFlecheSolide,
  dessinerZone,
  projeterCercle,
  projeterEllipse,
  tracerPolyligne,
} from './dessin'
import { ElementSprite } from './ElementSprite'
import { surTexturesPretes } from './textures/registreTextures'
import {
  type ContourNiveau,
  lireNombre,
  PENTE_DEFAUT,
  TYPE_PENTE_DEFAUT,
  vecteursPente,
} from './topo'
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
import { COULEUR_CONTOUR_ZONE, COULEUR_FLUX, COULEUR_FOND, COULEUR_GRILLE, COULEUR_SELECTION, COULEUR_SOL, iconeDuType } from './iconRegistry'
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
import { formatterLongueurM, formatterSurfaceM2 } from '../utils/unites'

extend({ Container, Graphics, Text })

const ROTATION_PAR_PIXEL = 0.008
const TAILLE_GRILLE = 24
const HIT_AREA = new Rectangle(-1e5, -1e5, 2e5, 2e5)

// Animations de caméra (clic boussole, double-clic de recentrage) : même durée
// et même courbe pour une sensation homogène.
const DUREE_ANIM_CAMERA = 420
const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2)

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

// Étiquette d'altitude d'une ligne de niveau (teinte ocre du type).
const STYLE_ALTITUDE = {
  fontFamily: 'system-ui, sans-serif',
  fontSize: 12,
  fontWeight: '600',
  fill: 0x7a6440,
  stroke: { color: 0xf6f3ec, width: 3 },
}

const COULEUR_VECTEUR_PENTE = 0x4a6b7d
const RAYON_ANGLES_ZONE_PENTUE = 1.0

// Injecte les valeurs par défaut des types topo à la pose : les zones pentues et
// flèches de pente doivent toujours porter une pente (indication obligatoire) et
// la zone pentue est arrondie par défaut.
function appliquerDefautsTopo(data: ElementCreate): ElementCreate {
  if (data.type_catalogue === 'zone_pentue') {
    const geometrie =
      data.geometrie.type === 'polygone' && !((data.geometrie.rayon_angles ?? 0) > 0)
        ? { ...data.geometrie, rayon_angles: RAYON_ANGLES_ZONE_PENTUE }
        : data.geometrie
    return {
      ...data,
      geometrie,
      attributs: {
        pente_pct: PENTE_DEFAUT,
        type_pente: TYPE_PENTE_DEFAUT,
        orientation_deg: 0,
        ...(data.attributs ?? {}),
      },
    }
  }
  if (data.type_catalogue === 'fleche_pente') {
    return { ...data, attributs: { pente_pct: PENTE_DEFAUT, ...(data.attributs ?? {}) } }
  }
  return data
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
  // Faux en mode viewer / sans le verrou d'édition : force la lecture seule.
  editable?: boolean
}

export function IsoCanvas({
  scenario,
  catalogue,
  signalements,
  onExtremitesFlux,
  editable = true,
}: Props) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const interactionRef = useRef<Interaction | null>(null)
  // Animation de caméra en cours (réorientation boussole ou recentrage
  // double-clic) — une nouvelle animation annule la précédente.
  const animationCameraRef = useRef<number | null>(null)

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
  const setVueGeometrie = useUIStore((s) => s.setVueGeometrie)
  const demandeCentrage = useUIStore((s) => s.demandeCentrage)
  const effacerCentrage = useUIStore((s) => s.effacerCentrage)
  const panneauxMasques = useUIStore((s) => s.panneauxMasques)
  const ficheSurvol = useUIStore((s) => s.ficheSurvol)
  const basculerFicheSurvol = useUIStore((s) => s.basculerFicheSurvol)
  const unites = useUIStore((s) => s.unites)
  const afficherVecteursPente = useUIStore((s) => s.afficherVecteursPente)
  // Redessine quand une texture vectorielle finit de se rasteriser.
  const [versionTextures, setVersionTextures] = useState(0)
  useEffect(() => surTexturesPretes(() => setVersionTextures((v) => v + 1)), [])

  const creerElement = useCreerElement(scenario.id)
  const modifierElement = useModifierElement(scenario.id)
  const supprimerElement = useSupprimerElement(scenario.id)
  const ajouterElementPerspective = useAjouterElementPerspective(scenario.id)
  const retirerElementPerspective = useRetirerElementPerspective(scenario.id)
  const creerAnnotation = useCreerAnnotation(scenario.id)
  const modifierAnnotation = useModifierAnnotation(scenario.id)
  const supprimerAnnotation = useSupprimerAnnotation(scenario.id)
  const supprimerFlux = useSupprimerFlux(scenario.id)
  const enregistrerHistorique = useHistoriqueStore((s) => s.enregistrer)
  const { annuler, refaire } = useHistorique(scenario.id)

  // Crée un élément et enregistre l'action pour l'annulation (annuler = suppr.,
  // refaire = restauration avec le même id).
  const creerAvecHistorique = useCallback(
    async (data: ElementCreate, label: string): Promise<ElementScenario> => {
      const cree = await creerElement.mutateAsync(appliquerDefautsTopo(data))
      enregistrerHistorique({
        label,
        annuler: async () => {
          await api.supprimerElement(cree.id)
        },
        refaire: async () => {
          await api.restaurerElement(scenario.id, cree)
        },
      })
      return cree
    },
    [creerElement, enregistrerHistorique, scenario.id],
  )

  // Supprime des éléments et enregistre l'action (annuler = restauration).
  const supprimerAvecHistorique = useCallback(
    (ids: number[]) => {
      const elements = ids
        .map((id) => scenario.elements.find((e) => e.id === id))
        .filter((e): e is ElementScenario => e != null)
      if (elements.length === 0) return
      for (const e of elements) supprimerElement.mutate(e.id)
      enregistrerHistorique({
        label: 'Suppression',
        annuler: async () => {
          for (const e of elements) await api.restaurerElement(scenario.id, e)
        },
        refaire: async () => {
          for (const e of elements) await api.supprimerElement(e.id)
        },
      })
    },
    [scenario.elements, scenario.id, supprimerElement, enregistrerHistorique],
  )

  // Supprime un flux et enregistre l'action (annuler = restauration).
  const supprimerFluxAvecHistorique = useCallback(
    (fluxId: number) => {
      const flux = scenario.flux.find((f) => f.id === fluxId)
      if (!flux) return
      supprimerFlux.mutate(fluxId)
      enregistrerHistorique(
        commandeSuppression(
          'Suppression de flux',
          () => api.restaurerFlux(scenario.id, flux),
          () => api.supprimerFlux(fluxId),
        ),
      )
    },
    [scenario.flux, scenario.id, supprimerFlux, enregistrerHistorique],
  )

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

  const [menuVueOuvert, setMenuVueOuvert] = useState(false)
  // Infobulle de survol (fiche élément suivant le pointeur), affichée quand les
  // panneaux latéraux sont masqués — il n'y a alors plus de panneau « Élément ».
  const [survol, setSurvol] = useState<{ element: ElementScenario; x: number; y: number } | null>(
    null,
  )
  const [curseurMonde, setCurseurMonde] = useState<Point2D | null>(null)
  const [rectangleSelection, setRectangleSelection] = useState<{ a: Point2D; b: Point2D } | null>(null)
  const [geoTemporaire, setGeoTemporaire] = useState<{ id: number; geometrie: Geometrie } | null>(null)
  const [majEnfoncee, setMajEnfoncee] = useState(false)
  const altRef = useRef(false)
  // Coordonnées GPS du dernier clic (HUD) et repère « + » posé en terrain vide.
  const [coordsGps, setCoordsGps] = useState<{ lat: number; lon: number } | null>(null)
  const [marqueurMonde, setMarqueurMonde] = useState<Point2D | null>(null)
  // Masque les surcouches d'édition (repère, poignées, aperçu, rectangle) le
  // temps d'une capture d'image, pour qu'elles n'apparaissent pas dans le PNG.
  const [enCapture, setEnCapture] = useState(false)
  // Menu contextuel (clic droit dans l'emprise), positionné dans le wrapper.
  // elementId/fluxId null = clic sur terrain vide (coller uniquement).
  const [menu, setMenu] = useState<
    { x: number; y: number; monde: Point2D; elementId: number | null; fluxId: number | null } | null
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
  // Paliers 3-4 en lecture seule ; la vue terrain aussi (l'édition porte sur
  // l'esquisse) ; le mode viewer / sans verrou aussi (`editable`).
  const peutEditer = editionPossible(palier) && !vueTerrain && editable
  // Fiche au survol : à la demande, et toujours quand les panneaux sont masqués.
  const survolActif = ficheSurvol || panneauxMasques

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
      void creerAvecHistorique(
        {
          type_catalogue: outil.type,
          primitive_geometrique: 'polygone',
          geometrie: {
            type: 'polygone',
            points: trace,
            rayon_angles: outil.type === 'mare' ? 0.6 : 0,
          },
        },
        'Création',
      )
    } else if (outil.primitive === 'ligne' && trace.length >= 2) {
      void creerAvecHistorique(
        {
          type_catalogue: outil.type,
          primitive_geometrique: 'ligne',
          geometrie: { type: 'ligne', points: trace, mode: 'angulaire' },
        },
        'Création',
      )
    }
    useUIStore.getState().desarmerOutil()
  }, [creerAvecHistorique])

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
    const crees: ElementScenario[] = []
    for (const src of pressePapier) {
      crees.push(await creerElement.mutateAsync(proprietesCopie(src, decalage, decalage)))
    }
    useUIStore.getState().enregistrerCollage()
    setSelection(crees.map((e) => e.id))
    enregistrerHistorique({
      label: 'Collage',
      annuler: async () => {
        for (const e of crees) await api.supprimerElement(e.id)
      },
      refaire: async () => {
        for (const e of crees) await api.restaurerElement(scenario.id, e)
      },
    })
  }, [creerElement, setSelection, enregistrerHistorique, scenario.id])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      altRef.current = e.altKey
      setMajEnfoncee(e.shiftKey)
      const cible = document.activeElement
      if (cible instanceof HTMLInputElement || cible instanceof HTMLTextAreaElement) return
      if (e.ctrlKey || e.metaKey) {
        const touche = e.key.toLowerCase()
        if (touche === 'z' && !e.shiftKey) {
          void annuler()
          e.preventDefault()
          return
        }
        if (touche === 'y' || (touche === 'z' && e.shiftKey)) {
          void refaire()
          e.preventDefault()
          return
        }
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
      // Raccourcis de navigation (hors saisie de texte) : z = zoom avant,
      // Maj+z = zoom arrière, f = ajuster au terrain, Maj+f = ajuster sur
      // l'élément sélectionné.
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const touche = e.key.toLowerCase()
        const wrapper = wrapperRef.current
        if (touche === 'z' && wrapper?.clientWidth && wrapper.clientHeight) {
          const cam = useUIStore.getState().camera
          const facteur = e.shiftKey ? 1 / 1.3 : 1.3
          setCamera(
            zoomerVersPoint(cam, { x: wrapper.clientWidth / 2, y: wrapper.clientHeight / 2 }, facteur),
          )
          e.preventDefault()
          return
        }
        if (touche === 'f' && wrapper?.clientWidth && wrapper.clientHeight) {
          const cam = useUIStore.getState().camera
          const largeur = wrapper.clientWidth
          const hauteur = wrapper.clientHeight
          if (e.shiftKey) {
            const ids = useUIStore.getState().selectionIds
            const el = scenario.elements.find((x) => x.id === ids[ids.length - 1])
            if (el) {
              const pts = pointsAffichage(el.geometrie)
              const xs = pts.map((p) => p[0])
              const ys = pts.map((p) => p[1])
              const etendu =
                Math.max(...xs) - Math.min(...xs) > 0.5 || Math.max(...ys) - Math.min(...ys) > 0.5
              if (etendu) {
                setCamera(cadrer(pts.map(([x, y]) => ({ x, y })), largeur, hauteur, cam.plan))
              } else {
                // Élément quasi ponctuel : recentrer sans changer le zoom.
                const s = mondeVersEcran(pointReference(el.geometrie), cam)
                setCamera({
                  ...cam,
                  panX: cam.panX + (largeur / 2 - s.x),
                  panY: cam.panY + (hauteur / 2 - s.y),
                })
              }
              e.preventDefault()
              return
            }
          }
          setCamera(cadrer(pointsEmprise(), largeur, hauteur, cam.plan))
          e.preventDefault()
          return
        }
        if (touche === '0') {
          centrerSurZoneZero()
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
        const fluxSelectionne = useUIStore.getState().selectionFluxId
        if (fluxSelectionne != null) {
          supprimerFluxAvecHistorique(fluxSelectionne)
          setSelectionFlux(null)
        } else {
          supprimerAvecHistorique(useUIStore.getState().selectionIds)
          setSelection([])
        }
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
    supprimerAvecHistorique,
    supprimerFluxAvecHistorique,
    peutEditer,
    copierSelection,
    collerPressePapier,
    annuler,
    refaire,
    scenario,
    setCamera,
  ])

  const poserClic = (mondeBrut: Point2D, terminer = false) => {
    if (!outilArme) return
    // Accrochage grille + contours de zones, dérogation via Alt (spec 12.4).
    const monde = accrocher(mondeBrut, contoursZonesPermacoles, altRef.current)
    const point: [number, number] = [arrondir(monde.x), arrondir(monde.y)]
    const type = typesParSlug.get(outilArme.type)
    switch (outilArme.primitive) {
      case 'point':
        void creerAvecHistorique(
          {
            type_catalogue: outilArme.type,
            primitive_geometrique: 'point',
            geometrie: { type: 'point', x: point[0], y: point[1] },
          },
          'Création',
        )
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
            void creerAvecHistorique(
              {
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
              },
              'Création',
            )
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
            void creerAvecHistorique(
              {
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
              },
              'Création',
            )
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
    // Une interaction interrompt l'animation de caméra en cours.
    if (animationCameraRef.current !== null) {
      cancelAnimationFrame(animationCameraRef.current)
      animationCameraRef.current = null
    }
    // Valide une saisie en cours dans le panneau avant de changer la sélection :
    // le blur natif du champ n'arriverait qu'après ce changement d'état (qui
    // démonte ou réinitialise le champ), et la valeur saisie serait perdue.
    const actif = document.activeElement
    if (actif instanceof HTMLElement && (actif.tagName === 'INPUT' || actif.tagName === 'TEXTAREA')) {
      actif.blur()
    }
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
            const id = selectionPrincipale.id
            modifierElement.mutate({ elementId: id, data: { geometrie: nouvelle } })
            enregistrerHistorique(
              commandeModif(
                'Suppression de sommet',
                (g: Geometrie) => api.modifierElement(id, { geometrie: g }),
                geometrie,
                nouvelle,
              ),
            )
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

    // 2. Flux d'abord (dessinés au premier plan, zone de clic fine et précise),
    // puis éléments, puis zones. Un clic qui sélectionne retire le repère « + ».
    const fluxTouche = fluxSousCurseur(tracesFlux, ecran)
    if (fluxTouche) {
      setMarqueurMonde(null)
      setSelectionFlux(fluxTouche.id)
      return
    }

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

    // Fiche de survol suivant le pointeur (activée à la demande, ou d'office
    // panneaux masqués ; hors interaction et hors outil de tracé).
    if (survolActif && !interactionRef.current && !outilArme && !modeFlux) {
      const cible =
        elementSousCurseur(elementsTries, monde, ecran, camera) ??
        elementSousCurseur(trierParProfondeur(zones), monde, ecran, camera)
      setSurvol(cible ? { element: cible, x: ecran.x, y: ecran.y } : null)
    } else {
      setSurvol(null)
    }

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
      const id = interaction.elementId
      const ancienne = interaction.geometrieInitiale
      const nouvelle = geoTemporaire.geometrie
      try {
        await modifierElement.mutateAsync({ elementId: id, data: { geometrie: nouvelle } })
        if (JSON.stringify(ancienne) !== JSON.stringify(nouvelle)) {
          enregistrerHistorique({
            label: interaction.mode === 'poignee' ? 'Édition de géométrie' : 'Déplacement',
            annuler: async () => {
              await api.modifierElement(id, { geometrie: ancienne })
            },
            refaire: async () => {
              await api.modifierElement(id, { geometrie: nouvelle })
            },
          })
        }
      } finally {
        setGeoTemporaire(null)
      }
    }
  }

  // Double-clic sur une arête : insertion de sommet (spec 12.8).
  const onPointerTap = (e: FederatedPointerEvent) => {
    if (e.detail !== 2) return
    const ecran = { x: e.global.x, y: e.global.y }
    const monde = ecranVersMonde(ecran, camera)
    // En édition, double-cliquer sur une arête de l'élément sélectionné ajoute
    // un sommet (comportement prioritaire).
    if (selectionPrincipale && peutEditer) {
      const geometrie = selectionPrincipale.geometrie
      const arete = areteSousCurseur(geometrie, ecran, camera)
      if (arete !== null) {
        const id = selectionPrincipale.id
        const apres = ajouterSommet(geometrie, arete, monde)
        modifierElement.mutate({ elementId: id, data: { geometrie: apres } })
        enregistrerHistorique(
          commandeModif(
            'Ajout de sommet',
            (g: Geometrie) => api.modifierElement(id, { geometrie: g }),
            geometrie,
            apres,
          ),
        )
        return
      }
    }
    // Sinon : recentre le canevas sur le point double-cliqué (animé).
    animerCentrageSurEcran(ecran)
  }

  const onWheel = (e: FederatedWheelEvent) => {
    const facteur = e.deltaY < 0 ? 1.15 : 1 / 1.15
    setCamera(zoomerVersPoint(camera, { x: e.global.x, y: e.global.y }, facteur))
  }

  // Télécharge le rendu du canvas en PNG : le WebGL (grille, zones, éléments,
  // flux) plus les surcouches HTML/SVG (annotations, échelle, boussole),
  // rasterisées via html2canvas. On exclut le bouton, les bandeaux d'aide et le
  // relevé GPS, qui sont des contrôles/messages transitoires.
  const telechargerImage = async () => {
    const wrapper = wrapperRef.current
    if (!wrapper) return
    // Masque les surcouches d'édition et laisse Pixi redessiner (deux frames)
    // avant de lire le tampon WebGL.
    setEnCapture(true)
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    )
    try {
      const rendu = await html2canvas(wrapper, {
        backgroundColor: `#${COULEUR_FOND.toString(16).padStart(6, '0')}`,
        scale: window.devicePixelRatio || 1,
        logging: false,
        ignoreElements: (el) =>
          el.classList?.contains('canvas-outils-vue') ||
          el.classList?.contains('canvas-bandeau') ||
          el.classList?.contains('coords-gps'),
      })
      rendu.toBlob((blob) => {
        if (!blob) return
        const url = URL.createObjectURL(blob)
        const lien = document.createElement('a')
        lien.href = url
        lien.download = `${(scenario.nom || 'scenario').replace(/[^\w-]+/g, '_')}.png`
        lien.click()
        URL.revokeObjectURL(url)
      }, 'image/png')
    } finally {
      setEnCapture(false)
    }
  }

  // Points d'emprise du terrain servant au cadrage (contour de parcelle, ou
  // rectangle englobant par défaut).
  const pointsEmprise = (): Point2D[] =>
    (contourGrille ?? [
      [emprise.minX, emprise.minY],
      [emprise.maxX, emprise.minY],
      [emprise.maxX, emprise.maxY],
      [emprise.minX, emprise.maxY],
    ]).map(([x, y]) => ({ x, y }))

  // Bascule vue isométrique ↔ vue plan (orthographique, du dessus) et recadre
  // sur le terrain (échelles différentes, rotation remise à zéro = plan nord en
  // haut, comme un plan classique).
  const basculerVuePlan = () => {
    const plan = !camera.plan
    const wrapper = wrapperRef.current
    if (!wrapper?.clientWidth || !wrapper.clientHeight) {
      setCamera({ ...camera, plan, rotation: 0 })
      return
    }
    setCamera(cadrer(pointsEmprise(), wrapper.clientWidth, wrapper.clientHeight, plan))
  }

  // Dézoome/recadre pour afficher tout le terrain sur le canevas (sans changer
  // de projection ni de rotation — juste le cadrage).
  const ajusterAuTerrain = () => {
    const wrapper = wrapperRef.current
    if (!wrapper?.clientWidth || !wrapper.clientHeight) return
    setCamera(cadrer(pointsEmprise(), wrapper.clientWidth, wrapper.clientHeight, camera.plan))
  }

  // Centre la vue sur la zone permacole dont le numéro est le plus proche de 0
  // (cœur du design), en conservant le zoom courant.
  const centrerSurZoneZero = () => {
    const wrapper = wrapperRef.current
    if (!wrapper?.clientWidth || !wrapper.clientHeight) return
    const candidates = zonesPermacoles.filter((z) => z.attributs?.numero_zone != null)
    const cible = candidates.reduce<ElementScenario | null>((meilleure, z) => {
      if (!meilleure) return z
      const dz = Math.abs(Number(z.attributs?.numero_zone))
      const dMeilleure = Math.abs(Number(meilleure.attributs?.numero_zone))
      return dz < dMeilleure ? z : meilleure
    }, null)
    if (!cible) return
    // Caméra fraîche (aussi appelable via le raccourci clavier « 0 »).
    const cam = useUIStore.getState().camera
    const ecran = mondeVersEcran(pointReference(cible.geometrie), cam)
    setCamera({
      ...cam,
      panX: cam.panX + (wrapper.clientWidth / 2 - ecran.x),
      panY: cam.panY + (wrapper.clientHeight / 2 - ecran.y),
    })
  }

  // Réoriente la vue via la boussole, en pivotant autour du centre du canevas.
  // La cible « nord en haut » dépend de la projection : en vue plan le nord
  // (monde) doit pointer vers le haut, en iso la projection 2:1 impose un
  // décalage de −45°. Si l'on est déjà orienté nord, un nouveau clic bascule au
  // sud (demi-tour) : les clics successifs alternent nord ↔ sud. L'animation
  // (≈420 ms, ease-in-out) donne l'impression de tourner soi-même la carte.
  const orienterNord = () => {
    if (animationCameraRef.current !== null) cancelAnimationFrame(animationCameraRef.current)
    const wrapper = wrapperRef.current
    const t = ((terrain?.rotation_deg ?? 0) * Math.PI) / 180
    // Angle (monde) du vecteur nord : (sin t, −cos t).
    const angleNord = Math.atan2(-Math.cos(t), Math.sin(t))
    const cibleNord = (camera.plan ? -Math.PI / 2 : (-3 * Math.PI) / 4) - angleNord
    // Déjà aligné au nord ? → viser le sud (demi-tour).
    const ecartNord = Math.atan2(
      Math.sin(camera.rotation - cibleNord),
      Math.cos(camera.rotation - cibleNord),
    )
    const cible = Math.abs(ecartNord) < 1e-2 ? cibleNord + Math.PI : cibleNord
    // Delta ramené au chemin le plus court (∈ [−π, π]).
    const delta = Math.atan2(Math.sin(cible - camera.rotation), Math.cos(cible - camera.rotation))
    const centre = wrapper
      ? { x: wrapper.clientWidth / 2, y: wrapper.clientHeight / 2 }
      : { x: 0, y: 0 }
    if (Math.abs(delta) < 1e-3) {
      setCamera(tournerAutourPoint(camera, centre, delta))
      return
    }
    const depart = camera
    const t0 = performance.now()
    const etape = (maintenant: number) => {
      const p = Math.min(1, (maintenant - t0) / DUREE_ANIM_CAMERA)
      // On repart toujours de `depart` : le point-monde sous le centre reste fixe
      // pendant toute la rotation (pas de dérive cumulée).
      setCamera(tournerAutourPoint(depart, centre, delta * easeInOut(p)))
      animationCameraRef.current = p < 1 ? requestAnimationFrame(etape) : null
    }
    animationCameraRef.current = requestAnimationFrame(etape)
  }

  // Recentre le canevas sur un point écran (double-clic), en animant le pan avec
  // la même durée/courbe que la rotation de la boussole.
  const animerCentrageSurEcran = (ecran: Point2D) => {
    if (animationCameraRef.current !== null) cancelAnimationFrame(animationCameraRef.current)
    const wrapper = wrapperRef.current
    if (!wrapper?.clientWidth || !wrapper.clientHeight) return
    // Pan cible pour amener le point sous le curseur au centre du canevas.
    const panXCible = camera.panX + (wrapper.clientWidth / 2 - ecran.x)
    const panYCible = camera.panY + (wrapper.clientHeight / 2 - ecran.y)
    const depart = camera
    const t0 = performance.now()
    const etape = (maintenant: number) => {
      const e = easeInOut(Math.min(1, (maintenant - t0) / DUREE_ANIM_CAMERA))
      setCamera({
        ...depart,
        panX: depart.panX + (panXCible - depart.panX) * e,
        panY: depart.panY + (panYCible - depart.panY) * e,
      })
      animationCameraRef.current = e < 1 ? requestAnimationFrame(etape) : null
    }
    animationCameraRef.current = requestAnimationFrame(etape)
  }

  // Le point cliqué est-il dans l'emprise du terrain (contour de parcelle, ou
  // rectangle par défaut) ?
  const dansEmprise = (p: Point2D): boolean => {
    if (contourGrille) return pointDansPolygone(p, contourGrille)
    const { minX, maxX, minY, maxY } = emprise
    return p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY
  }

  // Clic droit dans l'emprise : menu contextuel. Sur un élément : copier /
  // perspectives / supprimer ; sur un flux : supprimer ; sur terrain vide :
  // coller à l'endroit cliqué.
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
    // Flux d'abord (au premier plan), puis éléments/zones sous-jacents.
    const fluxTouche = fluxSousCurseur(tracesFlux, ecran)
    if (fluxTouche) {
      setSelectionFlux(fluxTouche.id)
      setMenu({ x: ecran.x, y: ecran.y, monde, elementId: null, fluxId: fluxTouche.id })
      return
    }
    const cible =
      elementSousCurseur(elementsTries, monde, ecran, camera) ??
      elementSousCurseur(trierParProfondeur(zones), monde, ecran, camera)
    if (cible) {
      setSelection([cible.id])
      setMenu({ x: ecran.x, y: ecran.y, monde, elementId: cible.id, fluxId: null })
      return
    }
    setMenu({ x: ecran.x, y: ecran.y, monde, elementId: null, fluxId: null })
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
    const crees: ElementScenario[] = []
    for (const src of presse) {
      crees.push(await creerElement.mutateAsync(proprietesCopie(src, dx, dy)))
    }
    setSelection(crees.map((e) => e.id))
    enregistrerHistorique({
      label: 'Collage',
      annuler: async () => {
        for (const e of crees) await api.supprimerElement(e.id)
      },
      refaire: async () => {
        for (const e of crees) await api.restaurerElement(scenario.id, e)
      },
    })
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
        g.stroke({ width: 2, color: COULEUR_CONTOUR_ZONE })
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
    setCamera(cadrer(pointsEmprise(), largeur, hauteur, camera.plan))
    cleCadrageRef.current = cle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenario.id, contourGrille, emprise.minX, emprise.maxX, emprise.minY, emprise.maxY, setCamera])

  // Annule une éventuelle animation de caméra au démontage.
  useEffect(
    () => () => {
      if (animationCameraRef.current !== null) cancelAnimationFrame(animationCameraRef.current)
    },
    [],
  )

  // Recentre le canevas sur l'élément/flux sélectionné depuis le panneau
  // Perspectives (demande posée dans le store, consommée ici — on garde le zoom).
  useEffect(() => {
    if (!demandeCentrage) return
    const wrapper = wrapperRef.current
    if (!wrapper?.clientWidth || !wrapper.clientHeight) {
      effacerCentrage()
      return
    }
    let cible: Point2D | null = null
    if (demandeCentrage.type === 'element') {
      const el = scenario.elements.find((e) => e.id === demandeCentrage.id)
      if (el) cible = pointReference(el.geometrie)
    } else {
      const f = scenario.flux.find((x) => x.id === demandeCentrage.id)
      const src = f && scenario.elements.find((e) => e.id === f.source_id)
      const dst = f && scenario.elements.find((e) => e.id === f.destination_id)
      if (src && dst) {
        const a = pointReference(src.geometrie)
        const b = pointReference(dst.geometrie)
        cible = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      }
    }
    if (cible) {
      const ecran = mondeVersEcran(cible, camera)
      setCamera({
        ...camera,
        panX: camera.panX + (wrapper.clientWidth / 2 - ecran.x),
        panY: camera.panY + (wrapper.clientHeight / 2 - ecran.y),
      })
    }
    effacerCentrage()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demandeCentrage])

  // L'élément dont la fiche de survol est affichée est mis en surbrillance
  // (même traitement visuel que la sélection).
  const idSurvole = survol?.element.id ?? null
  const enEvidence = (id: number) => selectionIds.includes(id) || id === idSurvole

  const drawZones = useCallback(
    (g: Graphics) => {
      g.clear()
      for (const zone of zonesPermacoles) {
        const numero = zone.attributs?.numero_zone != null ? Number(zone.attributs.numero_zone) : null
        dessinerZone(g, geometrieAffichee(zone).geometrie, false, numero, camera, enEvidence(zone.id))
      }
      for (const zone of zonesFonctionnelles) {
        dessinerZone(g, geometrieAffichee(zone).geometrie, true, null, camera, enEvidence(zone.id))
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scenario.elements, camera, selectionIds, idSurvole, geoTemporaire, vueGeometrie],
  )

  // Calque « vecteurs de pente » : flèches auto-générées depuis les courbes de
  // niveau (opt-in). Ne fait rien tant que le calque est masqué.
  const drawVecteursPente = useCallback(
    (g: Graphics) => {
      g.clear()
      if (!afficherVecteursPente) return
      const contours: ContourNiveau[] = scenario.elements
        .filter(
          (e) =>
            e.type_catalogue === 'ligne_niveau' &&
            e.visible &&
            geometrieAffichee(e).geometrie.type === 'ligne',
        )
        .map((e) => ({
          points: pointsAffichage(geometrieAffichee(e).geometrie),
          altitude: lireNombre(e.attributs, 'altitude', NaN),
        }))
      for (const v of vecteursPente(contours, tailleCelluleM)) {
        dessinerFlecheSolide(
          g,
          [mondeVersEcran(v.a, camera), mondeVersEcran(v.b, camera)],
          COULEUR_VECTEUR_PENTE,
          v.epaisseur,
          false,
        )
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [afficherVecteursPente, scenario.elements, camera, tailleCelluleM, vueGeometrie, geoTemporaire],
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
      if (!selectionPrincipale || !peutEditer || enCapture) return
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
    [selectionPrincipale, geoTemporaire, camera, peutEditer, enCapture],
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
      if (enCapture) return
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
    [outilArme, curseurMonde, traceEnCours, camera, modeFlux, fluxSourceId, enCapture],
  )

  const drawRectangle = useCallback(
    (g: Graphics) => {
      g.clear()
      if (!rectangleSelection || enCapture) return
      const { a, b } = rectangleSelection
      g.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y))
      g.fill({ color: COULEUR_SELECTION, alpha: 0.08 })
      g.stroke({ width: 1, color: COULEUR_SELECTION })
    },
    [rectangleSelection, enCapture],
  )

  // Repère « + » discret sur le point cliqué en terrain vide (suit pan/zoom).
  const drawMarqueur = useCallback(
    (g: Graphics) => {
      g.clear()
      if (!marqueurMonde || enCapture) return
      const p = mondeVersEcran(marqueurMonde, camera)
      const r = 7
      g.moveTo(p.x - r, p.y)
      g.lineTo(p.x + r, p.y)
      g.moveTo(p.x, p.y - r)
      g.lineTo(p.x, p.y + r)
      g.stroke({ width: 1.5, color: COULEUR_SELECTION, alpha: 0.7 })
    },
    [marqueurMonde, camera, enCapture],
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

  // Étiquette d'altitude au milieu de chaque ligne de niveau visible.
  const etiquettesAltitude = scenario.elements
    .filter((e) => e.type_catalogue === 'ligne_niveau' && e.visible)
    .map((e) => {
      const p = mondeVersEcran(pointReference(geometrieAffichee(e).geometrie), camera)
      const alt = lireNombre(e.attributs, 'altitude', NaN)
      return { id: e.id, texte: Number.isFinite(alt) ? `${alt} m` : '', x: p.x, y: p.y }
    })
    .filter((e) => e.texte)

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
      onPointerLeave={() => setSurvol(null)}
    >
      <Application
        resizeTo={wrapperRef}
        background={COULEUR_FOND}
        antialias
        preserveDrawingBuffer
      >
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
          <pixiGraphics draw={drawVecteursPente} eventMode="none" />
          {etiquettesZones.map((e) =>
            createElement('pixiText', {
              key: `zone-${e.id}`,
              text: e.texte,
              x: e.x,
              y: e.y,
              anchor: 0.5,
              style: e.fonctionnelle
                ? { ...STYLE_ZONE, fill: 0x3d5266, fontStyle: 'italic' }
                : { ...STYLE_ZONE, fill: COULEUR_CONTOUR_ZONE },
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
                selectionnee={enEvidence(element.id)}
                traitEsquisse={vueTerrain && repli}
                reduitEnPoint={formeReduiteEnPoint(palier, false, geometrie.type === 'ligne')}
                avecSprite={palier === 1}
                versionTextures={versionTextures}
              />
            )
          })}
          <pixiGraphics draw={drawFlux} eventMode="none" />
          {etiquettesAltitude.map((e) =>
            createElement('pixiText', {
              key: `alt-${e.id}`,
              text: e.texte,
              x: e.x,
              y: e.y,
              anchor: 0.5,
              style: STYLE_ALTITUDE,
              eventMode: 'none',
            }),
          )}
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
      <div className="canvas-outils-vue canvas-outils-droite">
        <button
          type="button"
          className="canvas-hud-btn"
          onClick={basculerFicheSurvol}
          aria-pressed={survolActif}
          disabled={panneauxMasques}
          title={
            panneauxMasques
              ? 'Fiche au survol : automatique (panneaux masqués)'
              : survolActif
                ? 'Masquer la fiche au survol des éléments'
                : 'Afficher une fiche au survol des éléments'
          }
        >
          ⓘ
        </button>
        <div className="canvas-vue-menu">
          <button
            type="button"
            className="canvas-hud-btn"
            onClick={() => setMenuVueOuvert((o) => !o)}
            aria-haspopup="menu"
            aria-expanded={menuVueOuvert}
            title="Options d'affichage"
          >
            Vue ▾
          </button>
          {menuVueOuvert && (
            <>
              <div className="menu-profil-fond" onClick={() => setMenuVueOuvert(false)} />
              <div className="canvas-vue-liste" role="menu">
                <div className="menu-actions-vue">
                  <span>Géométrie</span>
                  <div className="bascule">
                    <button
                      type="button"
                      className={vueGeometrie === 'esquisse' ? 'actif' : ''}
                      onClick={() => setVueGeometrie('esquisse')}
                      title="Géométrie de conception (dessin de l'esquisse)"
                    >
                      Conception
                    </button>
                    <button
                      type="button"
                      className={vueGeometrie === 'terrain' ? 'actif' : ''}
                      onClick={() => setVueGeometrie('terrain')}
                      title="Géométrie relevée / vérifiée sur le terrain"
                    >
                      Terrain
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuVueOuvert(false)
                    ajusterAuTerrain()
                  }}
                  title="Dézoomer pour voir tout le terrain"
                >
                  ⤢ Ajuster au terrain
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuVueOuvert(false)
                    centrerSurZoneZero()
                  }}
                  title="Centrer sur la zone la plus proche de 0 (cœur du design)"
                >
                  ⊙ Centrer sur la zone 0
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      <div className="canvas-outils-vue">
        <button
          type="button"
          className="canvas-hud-btn"
          onClick={() => void telechargerImage()}
          title="Télécharger le canvas en image (PNG)"
        >
          ⤓ Image
        </button>
        <button
          type="button"
          className="canvas-hud-btn"
          onClick={basculerVuePlan}
          aria-pressed={Boolean(camera.plan)}
          title={
            camera.plan
              ? 'Revenir à la vue en perspective (isométrique)'
              : 'Vue du dessus (plan vertical, comme un plan classique)'
          }
        >
          {camera.plan ? '⬔ Perspective' : '▦ Plan'}
        </button>
      </div>
      {!peutEditer && (
        <div className="canvas-bandeau">
          {!editable
            ? 'Lecture seule — vous n’avez pas la main sur ce scénario'
            : vueTerrain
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
      {survol &&
        (() => {
          const e = survol.element
          const type = typesParSlug.get(e.type_catalogue)
          const mesure = mesureGeometrie(e.geometrie)
          const mesureTxt = mesure
            ? mesure.type === 'aire'
              ? `Surface : ${formatterSurfaceM2(mesure.valeur * tailleCelluleM ** 2, unites)}`
              : `Longueur : ${formatterLongueurM(mesure.valeur * tailleCelluleM, unites)}`
            : null
          const numZone =
            e.attributs?.numero_zone != null
              ? Number(e.attributs.numero_zone)
              : (() => {
                  const z = scenario.elements.find((x) => x.id === e.zone_permacole_id)
                  return z?.attributs?.numero_zone != null ? Number(z.attributs.numero_zone) : null
                })()
          const w = wrapperRef.current
          const flipX = w ? survol.x > w.clientWidth - 250 : false
          // Par défaut la fiche est AU-DESSUS du pointeur (meilleure lecture) ;
          // on ne bascule en dessous que près du bord supérieur du canevas.
          const flipY = w ? survol.y < 150 : false
          return (
            <div
              className={`survol-carte${flipX ? ' flip-x' : ''}${flipY ? ' flip-y' : ''}`}
              style={{
                left: survol.x,
                top: survol.y,
                transform: `translate(${flipX ? 'calc(-100% - 6px)' : '6px'}, ${
                  flipY ? '6px' : 'calc(-100% - 6px)'
                })`,
              }}
            >
              <div className="survol-titre">{e.nom || type?.libelle || e.type_catalogue}</div>
              <div className="survol-sous">
                {e.nom ? (type?.libelle ?? e.type_catalogue) : e.primitive_geometrique}
                {e.terrain_id != null && ' · préexistant'}
              </div>
              {mesureTxt && <div className="survol-ligne">{mesureTxt}</div>}
              <div className="survol-ligne">
                Zone permacole : {numZone != null ? `Z${numZone.toLocaleString('fr-FR')}` : '—'}
              </div>
              {e.description && <div className="survol-desc">{e.description}</div>}
            </div>
          )
        })()}
      <AnnotationsCouche
        annotations={scenario.annotations}
        elementsParId={elementsParId}
        camera={camera}
        onModifier={(annotationId, data) => {
          const a = scenario.annotations.find((x) => x.id === annotationId)
          modifierAnnotation.mutate({ annotationId, data })
          if (a) {
            const avant: Record<string, unknown> = {}
            for (const cle of Object.keys(data)) avant[cle] = (a as Record<string, unknown>)[cle]
            enregistrerHistorique(
              commandeModif(
                'Annotation',
                (d) => api.modifierAnnotation(annotationId, d),
                avant,
                data,
              ),
            )
          }
        }}
        onSupprimer={(annotationId) => {
          const a = scenario.annotations.find((x) => x.id === annotationId)
          supprimerAnnotation.mutate(annotationId)
          if (a)
            enregistrerHistorique(
              commandeSuppression(
                'Suppression d’annotation',
                () => api.restaurerAnnotation(scenario.id, a),
                () => api.supprimerAnnotation(annotationId),
              ),
            )
        }}
      />
      {pasGrille > 0 && (
        <EchelleCarre
          zoom={camera.zoom}
          pas={pasGrille}
          tailleCelluleM={tailleCelluleM}
          unites={unites}
          plan={camera.plan}
        />
      )}
      <BoussoleNord
        camera={camera}
        rotationTerrainDeg={terrain?.rotation_deg ?? 0}
        onOrienterNord={orienterNord}
      />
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
          fluxId={menu.fluxId}
          perspectives={scenario.perspectives}
          pressePapierVide={pressePapierVide}
          onCopier={() => {
            const el = scenario.elements.find((e) => e.id === menu.elementId)
            if (el) useUIStore.getState().copier([el])
          }}
          onColler={() => collerA(menu.monde)}
          onAnnoter={() => {
            if (menu.elementId == null) return
            void creerAnnotation.mutateAsync({ elementId: menu.elementId }).then((cree) =>
              enregistrerHistorique(
                commandeCreation(
                  'Annotation',
                  () => api.supprimerAnnotation(cree.id),
                  () => api.restaurerAnnotation(scenario.id, cree),
                ),
              ),
            )
          }}
          onTexture={() => {
            if (menu.elementId == null) return
            setSelection([menu.elementId])
            useUIStore.getState().setPanneau('element')
            useUIStore.getState().setDemandeTexture(true)
          }}
          estSurface={(() => {
            const t = scenario.elements.find((e) => e.id === menu.elementId)?.geometrie.type
            return t === 'polygone' || t === 'cercle' || t === 'ellipse'
          })()}
          aAnnotation={annotationsMenu.length > 0}
          annotationAffichee={annotationsMenu.some((a) => a.visible)}
          onBasculerAnnotation={() => {
            const cible = !annotationsMenu.some((a) => a.visible)
            const changees = annotationsMenu.filter((a) => a.visible !== cible)
            for (const a of changees)
              modifierAnnotation.mutate({ annotationId: a.id, data: { visible: cible } })
            enregistrerHistorique({
              label: cible ? 'Afficher annotation' : 'Cacher annotation',
              annuler: async () => {
                for (const a of changees)
                  await api.modifierAnnotation(a.id, { visible: a.visible })
              },
              refaire: async () => {
                for (const a of changees) await api.modifierAnnotation(a.id, { visible: cible })
              },
            })
          }}
          onAjouter={(perspectiveId) => {
            if (menu.elementId == null) return
            const elementId = menu.elementId
            ajouterElementPerspective.mutate({ perspectiveId, elementId })
            enregistrerHistorique(
              commandeCreation(
                'Ajout à une perspective',
                () => api.retirerElementPerspective(perspectiveId, elementId),
                () => api.ajouterElementPerspective(perspectiveId, elementId),
              ),
            )
          }}
          onRetirer={(perspectiveId) => {
            if (menu.elementId == null) return
            const elementId = menu.elementId
            retirerElementPerspective.mutate({ perspectiveId, elementId })
            enregistrerHistorique(
              commandeCreation(
                'Retrait d’une perspective',
                () => api.ajouterElementPerspective(perspectiveId, elementId),
                () => api.retirerElementPerspective(perspectiveId, elementId),
              ),
            )
          }}
          onSupprimer={() => {
            if (menu.elementId == null) return
            supprimerAvecHistorique([menu.elementId])
            setSelection([])
          }}
          onSupprimerFlux={() => {
            if (menu.fluxId == null) return
            supprimerFluxAvecHistorique(menu.fluxId)
            setSelectionFlux(null)
          }}
          onFermer={() => setMenu(null)}
        />
      )}
    </div>
  )
}
