import { Application, extend } from '@pixi/react'
import {
  Container,
  type FederatedPointerEvent,
  type FederatedWheelEvent,
  Graphics,
  Rectangle,
  Text,
} from 'pixi.js'
import { createElement, Fragment, type MouseEvent as ReactMouseEvent, useCallback, useEffect, useRef, useState } from 'react'

import type {
  Catalogue,
  ElementScenario,
  Geometrie,
  ScenarioDetail,
  SignalementScenario,
  TypeCatalogue,
} from '../api/client'
import { useElementsAvecRessources, useEtatCommentairesElements, useTerrain, useTypesFlux } from '../api/hooks'
import { SaisieCommentaireFlottante } from '../components/Commentaires'
import { useHistorique } from '../state/historique'
import { useUIStore } from '../state/uiStore'
import { decrireBaissiere, nomAffiche } from '../utils/baissieres'
import { formatterGps, grilleVersGps } from '../utils/geo'
import { raisonPlan, refusDeplacement } from '../utils/messageEdition'
import { couleurRessource, epaisseursFlux, etiquetteFlux, rangsFlux, ressourceDuFlux, traceEchange } from '../utils/echanges'
import { directionVent, ecartHachures, etiquetteContexte, iconeDElement } from '../utils/semiologie'
import { COULEUR_CONTOUR_SOL, etiquetteSol } from '../utils/sols'
import { estTerritoire, etiquetteTerrain, TERRAIN_INTEGRE } from '../utils/territoire'
import { AnnotationsCouche } from './AnnotationsCouche'
import { BoussoleNord } from './BoussoleNord'
import { ancrageBulle, tenteDeplacement } from './bulle'
import { CourantEau } from './CourantEau'
import { conduitDeLEau } from './courant'
import { SourceCadastre } from './BasculeCadastre'
import { attendreRendu, telechargerCanvasPng } from './captureImage'
import { useCadastrePlan } from './useCadastrePlan'
import {
  dessinerApercuPose,
  dessinerLienFlux,
  dessinerMarqueur,
  dessinerPoignees,
  dessinerRectangleSelection,
  dessinerCadastre,
  dessinerSolEtGrille,
} from './couchesDessin'
import { trierParEtendue, trierParProfondeur } from './depthSort'
import {
  dessinerAlerte,
  dessinerBadge,
  dessinerExtremite,
  dessinerFleche,
  dessinerFlecheEchange,
  dessinerFlecheSolide,
  dessinerPastilleCommentaires,
  dessinerPastilleRessources,
  dessinerPointCle,
  dessinerTropPlein,
  dessinerZone,
  dessinerZoneContexte,
  dessinerZoneSol,
} from './dessin'
import { EchelleBarre } from './EchelleBarre'
import { EchelleCarre } from './EchelleCarre'
import { ElementSprite } from './ElementSprite'
import { calculerEmprise, contourParcelle, dansEmprise, empriseVisible } from './emprise'
import { FicheSurvol } from './FicheSurvol'
import {
  anneaux,
  ajouterSommet,
  arrondir,
  contourMonde,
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
  poigneeSousCurseur,
} from './hitTest'
import { BandeauxCanvas, BulleCanvas, HudCanvas } from './HudCanvas'
import { assombrir, BAISSIERE_LISIBLE_PX, COULEUR_BAISSIERE, COULEUR_CONTOUR_ZONE, COULEUR_FLUX, COULEUR_FOND, iconeDuType } from './iconRegistry'
import { editableDeLoin, editionPossible, elementVisibleAuPalier, formeReduiteEnPoint, palierPourZoom } from './lod'
import { type CibleMenu, MenuContextuelCanvas } from './MenuContextuelCanvas'
import { geometrieEnCoursDePose } from './poseGeometrie'
import {
  type Camera,
  DEMI_LARGEUR_TUILE,
  directionEcran,
  ecranVersMonde,
  mondeVersEcran,
  type Point2D,
  tournerAutourPoint,
  zoomerVersPoint,
} from './projection'
import { ACCROCHAGE_TERRAIN, accrochageTerritoire, accrocher } from './snapping'
import { surTexturesPretes } from './textures/registreTextures'
import { type ContourNiveau, lireNombre, vecteursPente } from './topo'
import { useAltitudeDesign } from './useAltitudeDesign'
import { useBaissieres } from './useBaissieres'
import { useActionsCanvas } from './useActionsCanvas'
import { useCameraCanvas } from './useCameraCanvas'
import { usePose } from './usePose'
import { useRaccourcisClavier, useTouchesModificatrices } from './useRaccourcisClavier'

extend({ Container, Graphics, Text })

const ROTATION_PAR_PIXEL = 0.008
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

// Territoire : nom d'un terrain, d'un pôle, d'une contrainte ; ressource échangée.
const STYLES_CONTEXTE = {
  terrain: { ...STYLE_ZONE, fontSize: 14, fill: 0x2f2d29 },
  pole: { ...STYLE_ZONE, fill: 0x5c3c12 },
  commun: { ...STYLE_ZONE, fontSize: 12, fill: 0x3a372f },
  secteur: { ...STYLE_ZONE, fontSize: 11.5, fontStyle: 'italic', fill: 0x4a3a4f },
}
const PX_PAR_LETTRE_CONTEXTE = 5
const STYLE_FLUX = { ...STYLE_ZONE, fontSize: 11.5 }

// Étiquette d'altitude d'une ligne de niveau (teinte ocre du type).
const STYLE_ALTITUDE = {
  fontFamily: 'system-ui, sans-serif',
  fontSize: 12,
  fontWeight: '600',
  fill: 0x7a6440,
  stroke: { color: 0xf6f3ec, width: 3 },
}

// Repères des baissières (BS, KP, KL).
const STYLE_BAISSIERE = {
  fontFamily: 'system-ui, sans-serif',
  fontSize: 12,
  fontWeight: '700',
  fill: COULEUR_BAISSIERE,
  stroke: { color: 0xf6f3ec, width: 3 },
}
const STYLE_REPERE_BAISSIERE = { ...STYLE_BAISSIERE, fontSize: 10.5, fontWeight: '600' }

const BAISSIERE_DETAILLEE_PX = 420

const COULEUR_VECTEUR_PENTE = 0x4a6b7d

type Interaction =
  | { mode: 'pan'; ecranDepart: Point2D; cameraDepart: Camera }
  | { mode: 'rotation'; ecranDepart: Point2D; cameraDepart: Camera }
  | { mode: 'rectangle'; ecranDepart: Point2D }
  | { mode: 'deplacement'; elementId: number; geometrieInitiale: Geometrie; mondeDepart: Point2D }
  // Glisser un élément alors que la vue est trop éloignée : rien ne bouge, une
  // bulle le dit.
  | { mode: 'deplacementRefuse'; ecranDepart: Point2D; message: string }
  | { mode: 'poignee'; elementId: number; geometrieInitiale: Geometrie; poignee: Poignee }

interface Props {
  scenario: ScenarioDetail
  catalogue: Catalogue
  signalements: SignalementScenario[]
  onExtremitesFlux: (sourceId: number, destinationId: number) => void
  // Faux en mode viewer / sans le verrou d'édition : force la lecture seule.
  editable?: boolean
  // Pourquoi l'édition est impossible (menu contextuel) ; null = stylo tenu.
  raisonLecture?: string | null
  // Double-clic sur un terrain intégré.
  onOuvrirTerrain?: (element: ElementScenario) => void
}

// Canvas de conception : rendu Pixi (iso ou plan) et interactions pointeur.
// La caméra, la pose, les actions historisées, le clavier et le HUD vivent dans
// des modules dédiés (use*.ts, HudCanvas, MenuContextuelCanvas…).
export function IsoCanvas({
  scenario,
  catalogue,
  signalements,
  onExtremitesFlux,
  editable = true,
  raisonLecture = null,
  onOuvrirTerrain,
}: Props) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const interactionRef = useRef<Interaction | null>(null)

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
  const panneauxMasques = useUIStore((s) => s.panneauxMasques)
  const ficheSurvol = useUIStore((s) => s.ficheSurvol)
  const unites = useUIStore((s) => s.unites)
  const afficherVecteursPente = useUIStore((s) => s.afficherVecteursPente)
  // Redessine quand une texture vectorielle finit de se rasteriser.
  const [versionTextures, setVersionTextures] = useState(0)
  useEffect(() => surTexturesPretes(() => setVersionTextures((v) => v + 1)), [])

  const actions = useActionsCanvas(scenario, editable)
  const { annuler, refaire } = useHistorique(scenario.id)

  const { data: terrain } = useTerrain(scenario.terrain_id)
  const tailleCelluleM = terrain?.taille_cellule_m ?? 0.4
  const territoire = estTerritoire(terrain)
  const { data: typesFlux } = useTypesFlux()
  const contourGrille = contourParcelle(terrain?.contour)
  const emprise = calculerEmprise(contourGrille)

  // Fiche de survol suivant le pointeur (voir FicheSurvol).
  const [survol, setSurvol] = useState<{ element: ElementScenario; x: number; y: number } | null>(
    null,
  )
  const [curseurMonde, setCurseurMonde] = useState<Point2D | null>(null)
  const [rectangleSelection, setRectangleSelection] = useState<{ a: Point2D; b: Point2D } | null>(null)
  const [geoTemporaire, setGeoTemporaire] = useState<{ id: number; geometrie: Geometrie } | null>(null)
  const { altRef, majEnfoncee } = useTouchesModificatrices()
  // Rotation de la vue en cours au bouton du milieu (clic molette + glisser).
  const [rotationMolette, setRotationMolette] = useState(false)
  const curseurRotation = majEnfoncee || rotationMolette
  // Coordonnées GPS du dernier clic (HUD) et repère « + » posé en terrain vide.
  const [coordsGps, setCoordsGps] = useState<{ lat: number; lon: number } | null>(null)
  const [marqueurMonde, setMarqueurMonde] = useState<Point2D | null>(null)
  // Masque les surcouches d'édition (repère, poignées, aperçu, rectangle) le
  // temps d'une capture d'image, pour qu'elles n'apparaissent pas dans le PNG.
  const [enCapture, setEnCapture] = useState(false)
  const [menu, setMenu] = useState<CibleMenu | null>(null)

  // Réinitialise le HUD/repère au changement de scénario.
  useEffect(() => {
    setCoordsGps(null)
    setMarqueurMonde(null)
    useUIStore.getState().effacerBulle()
  }, [scenario.id])

  // --- Préparation des données -------------------------------------------

  const typesParSlug = new Map<string, TypeCatalogue>(catalogue.types.map((t) => [t.slug, t]))
  const altitudeDesign = useAltitudeDesign(scenario, terrain, typesParSlug)
  const baissieres = useBaissieres(scenario, terrain)
  const afficherAlertes = useUIStore((s) => s.afficherAlertes)
  const estZone = (e: ElementScenario) => typesParSlug.get(e.type_catalogue)?.est_zone != null
  const estGuilde = (e: ElementScenario) => Boolean(typesParSlug.get(e.type_catalogue)?.cultivable)

  const zones = scenario.elements.filter((e) => estZone(e) && e.visible)
  const natureZone = (e: ElementScenario) => typesParSlug.get(e.type_catalogue)?.est_zone
  const zonesPermacoles = zones
    .filter((e) => natureZone(e) === 'permacole')
    .sort((a, b) => Number(a.attributs?.numero_zone ?? 99) - Number(b.attributs?.numero_zone ?? 99))
  const zonesFonctionnelles = zones.filter((e) => natureZone(e) === 'fonctionnelle')
  const zonesSol = trierParEtendue(zones.filter((e) => natureZone(e) === 'sol'))
  // Contexte du territoire (terrains, pôles, contraintes) : la plus petite devant.
  const zonesContexte = trierParEtendue(
    zones.filter((e) => ['terrain', 'pole', 'secteur'].includes(natureZone(e) ?? '')),
  )
  const contoursAccrochage = [...zonesPermacoles, ...zonesSol, ...zonesContexte]
    .map((z) => z.geometrie)
    .filter((g): g is Extract<Geometrie, { type: 'polygone' }> => g.type === 'polygone')
    .flatMap(anneaux)

  const vueCamera = useCameraCanvas({
    wrapperRef,
    scenario,
    contourGrille,
    emprise,
    rotationTerrainDeg: terrain?.rotation_deg ?? 0,
    zonesPermacoles,
    territoire: terrain && territoire,
  })
  const { camera, setCamera } = vueCamera

  // Projection monde → écran de la caméra courante (tests de clic en pixels).
  const projeter = (p: Point2D) => mondeVersEcran(p, camera)

  // Taille d'une cellule à l'écran (px).
  const origineEcran = mondeVersEcran({ x: 0, y: 0 }, camera)
  const uniteEcran = mondeVersEcran({ x: 1, y: 0 }, camera)
  const pxParCellule = Math.hypot(uniteEcran.x - origineEcran.x, uniteEcran.y - origineEcran.y)
  const accrochage = territoire ? accrochageTerritoire(pxParCellule) : ACCROCHAGE_TERRAIN

  const { outilArme, traceEnCours, poserClic, terminerTrace } = usePose({
    typesParSlug,
    contoursAccrochage,
    altRef,
    creer: actions.creer,
    projeter,
    accrochage,
  })
  const palier = palierPourZoom(camera.zoom)
  // Pas de la grille visible, en cellules par rectangle dessiné (0 = pas de
  // grille au palier le plus éloigné). Partagé par le rendu et l'échelle.
  const pasGrille = palier === 1 ? 1 : palier === 2 ? 2 : palier === 3 ? 6 : 0
  const vueTerrain = vueGeometrie === 'terrain'
  // Palier 4 en lecture seule (voir lod.ts) ; la vue terrain aussi (l'édition porte sur
  // l'esquisse) ; le mode viewer / sans verrou aussi (`editable`).
  const tropLoin = !editionPossible(palier)
  const peutEditer = !tropLoin && !vueTerrain && editable
  // De loin, seules les zones se dessinent et se remodèlent.
  const peutTracer = (slug: string) =>
    actions.peutModifier({ type_catalogue: slug }) &&
    (peutEditer || (editable && !vueTerrain && editableDeLoin(typesParSlug.get(slug))))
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

  // Taille à l'écran (px) de la plus grande dimension d'un élément : les
  // formes encore lisibles ne sont pas réduites aux paliers éloignés.
  const tailleEcran = (g: Geometrie) => {
    if (palier < 3 || g.type === 'point') return 0
    const pts = contourMonde(g)
    const dx = Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x))
    const dy = Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y))
    return Math.max(dx, dy) * pxParCellule
  }

  const tailleBoite = (g: Geometrie) => {
    const xs = contourMonde(g).map((p) => projeter(p).x)
    return Math.max(...xs) - Math.min(...xs)
  }

  const elementsCanvas = scenario.elements.filter(
    (e) =>
      !estZone(e) &&
      e.visible &&
      elementVisibleAuPalier(palier, false, estGuilde(e), tailleEcran(geometrieAffichee(e).geometrie)),
  )
  const elementsTries = trierParProfondeur(
    elementsCanvas.map((e) => ({ ...e, geometrie: geometrieAffichee(e).geometrie })),
  )
  // Les sols, dessinés par-dessus les autres zones, se touchent d'abord.
  // Les zones de contexte sont le fond : elles se touchent en dernier.
  const zonesTriees = [
    ...zonesContexte,
    ...trierParProfondeur(zones.filter((e) => ['permacole', 'fonctionnelle'].includes(natureZone(e) ?? ''))),
    ...zonesSol,
  ]

  const elementsParId = new Map(scenario.elements.map((e) => [e.id, e]))
  const idsAvecRessources = useElementsAvecRessources(scenario)
  const etatsCommentaires = useEtatCommentairesElements(scenario)
  const idsAvecSignalement = new Set(
    [
      ...signalements.filter((s) => s.statut === 'en_attente').map((s) => s.element_id),
      ...(scenario.version_consultee ? [] : baissieres.signalements.map((s) => s.zoneId)),
    ].filter((id) => id != null),
  )

  // Tracés des flux : le long du chemin rattaché, sinon entre points de référence.
  // À l'échelle d'un territoire, ils sont l'essentiel de la carte : visibles de loin.
  const rangs = rangsFlux(scenario.flux)
  const epaisseurs = epaisseursFlux(scenario.flux)
  const tracesFlux =
    palier <= 2 || territoire
      ? scenario.flux
          .filter((flux) => flux.visible)
          .map((flux) => {
            const source = elementsParId.get(flux.source_id)
            const destination = elementsParId.get(flux.destination_id)
            const chemin = flux.chemin_id != null ? elementsParId.get(flux.chemin_id) : null
            let trace: Point2D[] = []
            if (chemin && chemin.geometrie.type === 'ligne') {
              trace = pointsAffichage(chemin.geometrie).map(([x, y]) => mondeVersEcran({ x, y }, camera))
            } else if (source && destination && territoire) {
              trace = traceEchange(source, destination, rangs.get(flux.id)).map((p) => mondeVersEcran(p, camera))
            } else if (source && destination) {
              trace = [
                mondeVersEcran(pointReference(geometrieAffichee(source).geometrie), camera),
                mondeVersEcran(pointReference(geometrieAffichee(destination).geometrie), camera),
              ]
            }
            return { flux, trace }
          })
      : []

  // Baissières telles qu'affichées : redécrites quand leur géométrie l'est
  // autrement (en cours de glisser, capture terrain) ; leur cascade attend.
  const baissieresAffichees = [...baissieres.descriptions.values()].flatMap((d) => {
    const element = elementsParId.get(d.id)!
    const { geometrie } = geometrieAffichee(element)
    if (geometrie === element.geometrie) return [{ ...d, chemin: baissieres.cascades.get(d.id)?.chemin }]
    const autre = decrireBaissiere(element, geometrie, baissieres.sol, tailleCelluleM)
    return autre ? [{ ...autre, chemin: undefined }] : []
  })
  // Lisibles selon la taille à l'écran, comme les formes : BS dès que la baissière
  // se distingue, point clé et extrémités de près (de loin, ceux d'un grand terrain se
  // chevaucheraient). Tous si elle est sélectionnée.
  const longueurPx = (b: { longueurM: number }) => (b.longueurM / tailleCelluleM) * pxParCellule
  const repereVisible = (b: { id: number; longueurM: number }) =>
    selectionIds.includes(b.id) || longueurPx(b) >= BAISSIERE_LISIBLE_PX
  const reperesDetailles = (b: { id: number; longueurM: number }) =>
    selectionIds.includes(b.id) || (!tropLoin && longueurPx(b) >= BAISSIERE_DETAILLEE_PX)

  const selectionPrincipale =
    selectionIds.length === 1 ? (elementsParId.get(selectionIds[0]) ?? null) : null
  const selectionRemodelable =
    selectionPrincipale !== null &&
    actions.peutModifier(selectionPrincipale) &&
    peutTracer(selectionPrincipale.type_catalogue)

  // Élément (hors zones d'abord, puis zones) sous le pointeur.
  const elementOuZoneSous = (monde: Point2D, ecran: Point2D) =>
    elementSousCurseur(elementsTries, monde, ecran, projeter, tailleCelluleM) ??
    elementSousCurseur(zonesTriees, monde, ecran, projeter)

  // --- Clavier ------------------------------------------------------------

  useRaccourcisClavier({
    peutEditer,
    peutSupprimer: editable,
    annuler: () => void annuler(),
    refaire: () => void refaire(),
    copier: actions.copierSelection,
    coller: () => void actions.collerPressePapier(),
    zoomer: vueCamera.zoomerAuCentre,
    ajusterAuTerrain: vueCamera.ajusterAuTerrain,
    ajusterSurSelection: () => {
      const ids = useUIStore.getState().selectionIds
      const el = scenario.elements.find((x) => x.id === ids[ids.length - 1])
      if (el) vueCamera.ajusterSurElement(el)
      return el != null
    },
    centrerSurZoneZero: vueCamera.centrerSurZoneZero,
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

  // --- Interactions pointeur ----------------------------------------------

  // Sélectionne un élément ou une zone cliqué (Ctrl = bascule dans la
  // sélection) et prépare son déplacement si l'édition est possible.
  const selectionnerCible = (
    id: number,
    geometrie: Geometrie,
    monde: Point2D,
    ecran: Point2D,
    ctrl: boolean,
  ) => {
    setMarqueurMonde(null)
    if (ctrl) {
      toggleSelection(id)
      return
    }
    setSelection([id])
    const element = elementsParId.get(id)
    const protection = element ? actions.protection(element) : null
    // Fond de carte, souvent plus grand que l'écran : le glisser déplace la vue.
    if (element?.provenance || element?.type_catalogue === TERRAIN_INTEGRE) {
      interactionRef.current = { mode: 'pan', ecranDepart: ecran, cameraDepart: camera }
      return
    }
    if (peutEditer && !protection) {
      interactionRef.current = { mode: 'deplacement', elementId: id, geometrieInitiale: geometrie, mondeDepart: monde }
      return
    }
    const message =
      (peutEditer && protection) || refusDeplacement({ enDesign: editable, vueTerrain, tropLoin })
    if (message) interactionRef.current = { mode: 'deplacementRefuse', ecranDepart: ecran, message }
  }

  const onPointerDown = (e: FederatedPointerEvent) => {
    // Le clic droit est réservé au menu contextuel (géré par onContextMenu).
    if (e.button === 2) return
    // Une interaction interrompt l'animation de caméra en cours.
    vueCamera.annulerAnimation()
    const ecranDown = { x: e.global.x, y: e.global.y }
    // Bouton du milieu (clic molette) : rotation de la vue, comme Maj+glisser —
    // jamais un clic de sélection ou de pose.
    if (e.button === 1) {
      setMenu(null)
      interactionRef.current = { mode: 'rotation', ecranDepart: ecranDown, cameraDepart: camera }
      setRotationMolette(true)
      return
    }
    // Valide une saisie en cours dans le panneau avant de changer la sélection :
    // le blur natif du champ n'arriverait qu'après ce changement d'état (qui
    // démonte ou réinitialise le champ), et la valeur saisie serait perdue.
    const actif = document.activeElement
    if (actif instanceof HTMLElement && (actif.tagName === 'INPUT' || actif.tagName === 'TEXTAREA')) {
      actif.blur()
    }
    const ecran = ecranDown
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
      const cible = elementOuZoneSous(monde, ecran)
      if (cible?.provenance) {
        useUIStore.getState().afficherBulle('Un flux relie des éléments de cette carte', monde)
      } else if (cible) {
        if (fluxSourceId === null) {
          setFluxSource(cible.id)
        } else if (cible.id !== fluxSourceId) {
          onExtremitesFlux(fluxSourceId, cible.id)
          setModeFlux(false)
        }
      }
      return
    }

    if (outilArme && peutTracer(outilArme.type)) {
      // Ctrl/Cmd+clic sur un polygone/trait : pose le dernier point et termine.
      poserClic(monde, e.ctrlKey || e.metaKey)
      return
    }

    // Sélection rectangle avec Ctrl/Cmd depuis le fond (spec 12.2).
    const ctrl = e.ctrlKey || e.metaKey

    // 1. Poignées d'édition de la sélection courante (Alt+clic = suppression de sommet).
    if (selectionPrincipale && selectionRemodelable) {
      const geometrie = geometrieAffichee(selectionPrincipale).geometrie
      const poignee = poigneeSousCurseur(geometrie, ecran, projeter)
      if (poignee) {
        if (e.altKey && poignee.type === 'sommet') {
          const nouvelle = supprimerSommet(geometrie, poignee.index)
          if (nouvelle !== geometrie) {
            actions.modifierGeometrie(selectionPrincipale.id, geometrie, nouvelle, 'Suppression de sommet')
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

    const cible = elementSousCurseur(elementsTries, monde, ecran, projeter, tailleCelluleM)
    if (cible) {
      selectionnerCible(cible.id, geometrieAffichee(elementsParId.get(cible.id)!).geometrie, monde, ecran, ctrl)
      return
    }

    const zoneTouchee = elementSousCurseur(zonesTriees, monde, ecran, projeter)
    if (zoneTouchee) {
      selectionnerCible(zoneTouchee.id, zoneTouchee.geometrie, monde, ecran, ctrl)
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
      const cible = elementOuZoneSous(monde, ecran)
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
      case 'deplacementRefuse':
        // Une seule bulle par geste : l'interaction s'arrête là.
        if (tenteDeplacement(interaction.ecranDepart, ecran)) {
          interactionRef.current = null
          useUIStore.getState().afficherBulle(interaction.message, monde)
        }
        return
      case 'deplacement': {
        const accroche = accrocher(monde, contoursAccrochage, altRef.current, accrochage)
        const dx = arrondir(accroche.x - interaction.mondeDepart.x)
        const dy = arrondir(accroche.y - interaction.mondeDepart.y)
        setGeoTemporaire({
          id: interaction.elementId,
          geometrie: translater(interaction.geometrieInitiale, dx, dy),
        })
        return
      }
      case 'poignee': {
        const accroche = accrocher(monde, contoursAccrochage, altRef.current, accrochage)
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
    setRotationMolette(false)
    if (!interaction) return
    if (interaction.mode === 'rectangle') {
      const rect = rectangleSelection
      setRectangleSelection(null)
      if (rect) {
        const [x1, x2] = [Math.min(rect.a.x, rect.b.x), Math.max(rect.a.x, rect.b.x)]
        const [y1, y2] = [Math.min(rect.a.y, rect.b.y), Math.max(rect.a.y, rect.b.y)]
        const ids = elementsTries
          .filter((el) => {
            if (el.provenance) return false
            const p = mondeVersEcran(pointReference(el.geometrie), camera)
            return p.x >= x1 && p.x <= x2 && p.y >= y1 && p.y <= y2
          })
          .map((el) => el.id)
        setSelection(ids)
      }
      return
    }
    if (
      interaction.mode === 'pan' ||
      interaction.mode === 'rotation' ||
      interaction.mode === 'deplacementRefuse'
    ) {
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

  // Double-clic : sur une arête de l'élément sélectionné (en édition), insère
  // un sommet (spec 12.8) ; ailleurs, recentre le canevas sur le point (animé).
  const onPointerTap = (e: FederatedPointerEvent) => {
    // Bouton principal uniquement (le clic molette est réservé à la rotation).
    if (e.button !== 0 || e.detail !== 2) return
    const ecran = { x: e.global.x, y: e.global.y }
    const monde = ecranVersMonde(ecran, camera)
    if (selectionPrincipale && selectionRemodelable) {
      const geometrie = selectionPrincipale.geometrie
      const arete = areteSousCurseur(geometrie, ecran, projeter)
      if (arete !== null) {
        const apres = ajouterSommet(geometrie, arete, monde)
        actions.modifierGeometrie(selectionPrincipale.id, geometrie, apres, 'Ajout de sommet')
        return
      }
    }
    const cible = !outilArme && !modeFlux && onOuvrirTerrain ? elementOuZoneSous(monde, ecran) : null
    if (cible?.type_catalogue === TERRAIN_INTEGRE) {
      onOuvrirTerrain?.(cible)
      return
    }
    vueCamera.animerCentrageSurEcran(ecran)
  }

  const onWheel = (e: FederatedWheelEvent) => {
    const facteur = e.deltaY < 0 ? 1.15 : 1 / 1.15
    setCamera(zoomerVersPoint(camera, { x: e.global.x, y: e.global.y }, facteur))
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
    if (!dansEmprise(monde, contourGrille, emprise)) {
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
    const cible = elementOuZoneSous(monde, ecran)
    if (cible) setSelection([cible.id])
    setMenu({ x: ecran.x, y: ecran.y, monde, elementId: cible?.id ?? null, fluxId: null })
  }

  // Télécharge le canvas en PNG, surcouches d'édition masquées le temps de la
  // capture.
  const telechargerImage = async () => {
    const wrapper = wrapperRef.current
    if (!wrapper) return
    setEnCapture(true)
    await attendreRendu()
    try {
      await telechargerCanvasPng(wrapper, scenario.nom)
    } finally {
      setEnCapture(false)
    }
  }

  // --- Couches de dessin ---------------------------------------------------

  const drawGrille = useCallback(
    (g: Graphics) => {
      const w = wrapperRef.current
      const visible =
        w && w.clientWidth && w.clientHeight
          ? empriseVisible(emprise, camera, w.clientWidth, w.clientHeight)
          : emprise
      dessinerSolEtGrille(g, camera, contourGrille, emprise, pasGrille, visible)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [camera, palier, contourGrille, emprise.minX, emprise.maxX, emprise.minY, emprise.maxY],
  )

  const cadastre = useCadastrePlan(terrain, camera, wrapperRef)
  const opaciteCadastre = useUIStore((s) => s.opaciteCadastre)
  const drawCadastre = useCallback(
    (g: Graphics) => {
      if (cadastre && terrain) dessinerCadastre(g, cadastre.texture, cadastre.emprise, terrain, camera)
      else g.clear()
    },
    [cadastre, terrain, camera],
  )

  // L'élément dont la fiche de survol est affichée est mis en surbrillance
  // (même traitement visuel que la sélection).
  const idSurvole = survol?.element.id ?? null
  const enEvidence = (id: number) => selectionIds.includes(id) || id === idSurvole

  const contexte = (g: Graphics, zone: ElementScenario) => {
    const w = wrapperRef.current
    const vent = directionVent(zone.attributs, terrain?.rotation_deg ?? 0)
    dessinerZoneContexte(
      g,
      geometrieAffichee(zone).geometrie,
      natureZone(zone) ?? '',
      iconeDElement(typesParSlug.get(zone.type_catalogue), zone.attributs),
      camera,
      {
        selectionnee: enEvidence(zone.id),
        vent: vent && directionEcran(vent, camera),
        ecart: ecartHachures(zone.attributs),
        vue: w ? { largeur: w.clientWidth, hauteur: w.clientHeight } : undefined,
      },
    )
  }

  const drawZones = useCallback(
    (g: Graphics) => {
      g.clear()
      // Aplats d'abord, trames des contraintes par-dessus.
      const estTrame = (z: ElementScenario) => natureZone(z) === 'secteur'
      for (const zone of zonesContexte) if (!estTrame(zone)) contexte(g, zone)
      for (const zone of zonesContexte) if (estTrame(zone)) contexte(g, zone)
      for (const zone of zonesPermacoles) {
        const numero = zone.attributs?.numero_zone != null ? Number(zone.attributs.numero_zone) : null
        dessinerZone(g, geometrieAffichee(zone).geometrie, false, numero, camera, enEvidence(zone.id))
      }
      for (const zone of zonesFonctionnelles) {
        dessinerZone(g, geometrieAffichee(zone).geometrie, true, null, camera, enEvidence(zone.id))
      }
      for (const zone of zonesSol) {
        dessinerZoneSol(g, geometrieAffichee(zone).geometrie, zone.attributs, camera, enEvidence(zone.id))
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scenario.elements, camera, selectionIds, idSurvole, geoTemporaire, vueGeometrie, terrain?.rotation_deg],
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
        const selectionne = flux.id === selectionFluxId
        if (territoire) {
          dessinerFlecheEchange(g, trace, couleurRessource(ressourceDuFlux(flux)), epaisseurs.get(flux.id), selectionne)
        } else {
          dessinerFleche(g, trace, COULEUR_FLUX, selectionne)
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scenario.flux, scenario.elements, camera, selectionFluxId, palier, geoTemporaire, territoire],
  )

  const drawBadges = useCallback(
    (g: Graphics) => {
      g.clear()
      // Ressources liées par l'ERP (spec 10.5) : à tous les paliers (un grand
      // terrain se voit en entier aux paliers éloignés), masquables (HUD).
      for (const id of idsAvecRessources) {
        const element = elementsParId.get(id)
        if (!element || !element.visible) continue
        const p = mondeVersEcran(pointReference(geometrieAffichee(element).geometrie), camera)
        dessinerPastilleRessources(g, { x: p.x - 14, y: p.y - 16 })
      }
      // Commentaires des lecteurs : bulle au-dessus du point de référence
      // (orangée si non lus ; coche si tous les fils sont traités), à tous les
      // paliers, masquable (HUD).
      for (const [id, etat] of etatsCommentaires) {
        const element = elementsParId.get(id)
        if (!element || !element.visible) continue
        const p = mondeVersEcran(pointReference(geometrieAffichee(element).geometrie), camera)
        dessinerPastilleCommentaires(g, { x: p.x, y: p.y - 30 }, etat)
      }
      if (palier > 2) return // les badges disparaissent aux paliers éloignés (spec 12.6)
      for (const id of idsAvecSignalement) {
        const element = id != null ? elementsParId.get(id) : null
        if (!element || !element.visible) continue
        const p = mondeVersEcran(pointReference(geometrieAffichee(element).geometrie), camera)
        dessinerBadge(g, { x: p.x + 14, y: p.y - 16 })
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [signalements, baissieres, idsAvecRessources, etatsCommentaires, scenario.elements, camera, palier, vueGeometrie],
  )

  const drawBaissieres = useCallback(
    (g: Graphics) => {
      g.clear()
      for (const b of baissieresAffichees) {
        if (repereVisible(b) && b.chemin && b.chemin.length > 1) dessinerTropPlein(g, b.chemin.map(projeter))
      }
      for (const b of baissieresAffichees) {
        if (!b.reperes || !reperesDetailles(b)) continue
        dessinerExtremite(g, projeter(b.a))
        dessinerExtremite(g, projeter(b.b))
        dessinerPointCle(g, projeter(b.pointCle))
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [baissieres, geoTemporaire, vueGeometrie, scenario.elements, camera, selectionIds, tailleCelluleM],
  )

  // Pentes inversées, à l'endroit où l'eau est retenue ; à tous les paliers.
  const drawAlertes = useCallback(
    (g: Graphics) => {
      g.clear()
      if (!afficherAlertes) return
      for (const b of baissieresAffichees) for (const p of b.pentesInversees) dessinerAlerte(g, projeter(p.milieu))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [baissieres, afficherAlertes, geoTemporaire, vueGeometrie, scenario.elements, camera],
  )

  const drawPoignees = useCallback(
    (g: Graphics) => {
      g.clear()
      if (!selectionPrincipale || !selectionRemodelable || enCapture) return
      const geometrie =
        geoTemporaire?.id === selectionPrincipale.id ? geoTemporaire.geometrie : selectionPrincipale.geometrie
      dessinerPoignees(g, geometrie, camera)
    },
    [selectionPrincipale, geoTemporaire, camera, selectionRemodelable, enCapture],
  )

  const apercuPose =
    outilArme && curseurMonde
      ? geometrieEnCoursDePose(outilArme, typesParSlug.get(outilArme.type), traceEnCours, curseurMonde)
      : null

  const drawApercu = useCallback(
    (g: Graphics) => {
      g.clear()
      if (enCapture) return
      // Lien source -> curseur en mode flux.
      if (modeFlux && fluxSourceId !== null && curseurMonde) {
        const source = elementsParId.get(fluxSourceId)
        if (source) dessinerLienFlux(g, pointReference(source.geometrie), curseurMonde, camera)
        return
      }
      if (!outilArme || !curseurMonde) return
      dessinerApercuPose(g, {
        primitive: outilArme.primitive,
        geometrie: apercuPose,
        trace: traceEnCours,
        curseur: curseurMonde,
        couleur: iconeDuType(typesParSlug.get(outilArme.type)).couleur,
        camera,
      })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [outilArme, curseurMonde, traceEnCours, camera, modeFlux, fluxSourceId, enCapture],
  )

  const drawRectangle = useCallback(
    (g: Graphics) => {
      g.clear()
      if (rectangleSelection && !enCapture) dessinerRectangleSelection(g, rectangleSelection.a, rectangleSelection.b)
    },
    [rectangleSelection, enCapture],
  )

  const drawMarqueur = useCallback(
    (g: Graphics) => {
      g.clear()
      if (marqueurMonde && !enCapture) dessinerMarqueur(g, marqueurMonde, camera)
    },
    [marqueurMonde, camera, enCapture],
  )

  // --- Étiquettes texte ----------------------------------------------------

  // Mesure temps réel (pose et édition par poignée).
  let etiquetteMesure: { texte: string; x: number; y: number } | null = null
  if (outilArme && curseurMonde) {
    const mesure = apercuPose && mesureGeometrie(apercuPose)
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

  // Numéro de zone toujours affiché en texte, jamais porté par la seule couleur (spec 13.4).
  // Une contrainte s'annonce à son bord supérieur : son milieu est souvent un terrain.
  const etiquettesZones = zones.flatMap((zone) => {
    const { geometrie } = geometrieAffichee(zone)
    const p = mondeVersEcran(pointReference(geometrie), camera)
    const nature = natureZone(zone)
    if (nature === 'terrain') return [{ id: zone.id, texte: etiquetteTerrain(zone, tailleBoite(geometrie)), x: p.x, y: p.y, nature }]
    if (nature === 'pole' || nature === 'secteur') {
      const texte = etiquetteContexte(zone, typesParSlug.get(zone.type_catalogue))
      if (nature === 'pole') return [{ id: zone.id, texte, x: p.x, y: p.y, nature }]
      // Trop petite pour son texte : sa trame et la légende suffisent.
      if (tailleBoite(geometrie) < texte.length * PX_PAR_LETTRE_CONTEXTE) return []
      const haut = contourMonde(geometrie).map(projeter).reduce((a, b) => (b.y < a.y ? b : a))
      return [{ id: zone.id, texte, x: (haut.x + p.x) / 2, y: haut.y + Math.min(16, (p.y - haut.y) / 2), nature }]
    }
    const numero = zone.attributs?.numero_zone
    const texte =
      nature === 'sol'
        ? etiquetteSol(zone)
        : nature === 'fonctionnelle'
          ? (zone.nom ?? String(zone.attributs?.fonction ?? 'zone'))
          : `Z${numero != null ? Number(numero).toLocaleString('fr-FR') : '?'}`
    return { id: zone.id, texte, x: p.x, y: p.y, nature }
  })

  // Infrastructures partagées, nommées sous leur emprise.
  const etiquettesCommuns = !territoire
    ? []
    : elementsCanvas
        .filter((e) => typesParSlug.get(e.type_catalogue)?.categories_menu.includes('communs'))
        .map((e) => {
          const { geometrie } = geometrieAffichee(e)
          const bas = Math.max(...contourMonde(geometrie).map((p) => projeter(p).y))
          const texte = nomAffiche(e, typesParSlug.get(e.type_catalogue)?.libelle)
          return { id: e.id, texte, x: projeter(pointReference(geometrie)).x, y: bas + 3 }
        })

  // Échanges : ressource et quantité, si la flèche est assez longue pour les porter.
  const etiquettesFlux = !territoire
    ? []
    : tracesFlux.flatMap(({ flux, trace }) => {
        const texte = etiquetteFlux(flux, typesFlux)
        const [a, b] = [trace[0], trace[trace.length - 1]]
        if (!a || Math.hypot(b.x - a.x, b.y - a.y) < texte.length * 6) return []
        const milieu = trace[Math.floor(trace.length / 2)]
        const couleur = couleurRessource(ressourceDuFlux(flux))
        return [{ id: flux.id, texte, x: milieu.x, y: milieu.y - 6 - (epaisseurs.get(flux.id) ?? 3) / 2, couleur }]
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

  // Baissières : BS sur la ligne ; KP et KL à leur point, de près ou sélectionnées.
  const etiquettesBaissieres = baissieresAffichees.flatMap((b) => {
    if (!b.reperes || !repereVisible(b)) return []
    const cle = projeter(b.pointCle)
    const titre = { id: `${b.id}-bs`, texte: b.reperes.bs, x: cle.x, y: cle.y - 13, detail: false }
    if (!reperesDetailles(b)) return [titre]
    const [a, z] = [projeter(b.a), projeter(b.b)]
    return [
      titre,
      { id: `${b.id}-kp`, texte: b.reperes.kp, x: cle.x, y: cle.y + 13, detail: true },
      { id: `${b.id}-a`, texte: b.reperes.klA, x: a.x, y: a.y - 11, detail: true },
      { id: `${b.id}-b`, texte: b.reperes.klB, x: z.x, y: z.y - 11, detail: true },
    ]
  })

  const curseur = curseurRotation
    ? undefined
    : outilArme || modeFlux
      ? 'crosshair'
      : peutEditer
        ? 'grab'
        : 'default'

  return (
    <div
      ref={wrapperRef}
      className={`canvas-wrapper${curseurRotation ? ' rotation-vue' : ''}`}
      style={curseurRotation ? undefined : { cursor: curseur }}
      onContextMenu={onContextMenu}
      // Empêche le défilement automatique natif du clic molette (Windows/Chrome).
      onMouseDown={(e) => {
        if (e.button === 1) e.preventDefault()
      }}
      onPointerLeave={() => setSurvol(null)}
    >
      <Application
        resizeTo={wrapperRef}
        background={COULEUR_FOND}
        antialias
        preserveDrawingBuffer
        // Initialisation asynchrone : un cadrage fait avant qu'elle aboutisse
        // (ouverture directe en 2D) ne serait pas dessiné ; on repose la caméra
        // pour que toutes les couches se redessinent.
        onInit={() => setCamera({ ...useUIStore.getState().camera })}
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
          <pixiGraphics draw={drawCadastre} alpha={opaciteCadastre} eventMode="none" />
          <pixiGraphics draw={drawZones} eventMode="none" />
          <pixiGraphics draw={drawVecteursPente} eventMode="none" />
          {etiquettesZones.map((e) =>
            createElement('pixiText', {
              key: `zone-${e.id}`,
              text: e.texte,
              x: e.x,
              y: e.y,
              anchor: 0.5,
              style:
                e.nature === 'terrain' || e.nature === 'pole' || e.nature === 'secteur'
                  ? STYLES_CONTEXTE[e.nature]
                  : e.nature === 'fonctionnelle'
                  ? { ...STYLE_ZONE, fill: 0x3d5266, fontStyle: 'italic' }
                  : { ...STYLE_ZONE, fill: e.nature === 'sol' ? COULEUR_CONTOUR_SOL : COULEUR_CONTOUR_ZONE },
              eventMode: 'none',
            }),
          )}
          {elementsTries.map((element) => {
            const original = elementsParId.get(element.id)!
            const { geometrie, repli } = geometrieAffichee(original)
            const type = typesParSlug.get(element.type_catalogue)
            return (
              <Fragment key={element.id}>
                <ElementSprite
                  element={original}
                  geometrie={geometrie}
                  icone={iconeDElement(type, original.attributs)}
                  camera={camera}
                  selectionnee={enEvidence(element.id)}
                  traitEsquisse={vueTerrain && repli}
                  reduitEnPoint={formeReduiteEnPoint(palier, false, geometrie.type === 'ligne', tailleEcran(geometrie))}
                  avecSprite={palier === 1}
                  versionTextures={versionTextures}
                  tailleCelluleM={tailleCelluleM}
                />
                {geometrie.type === 'ligne' && conduitDeLEau(type) && (
                  <CourantEau
                    element={original}
                    geometrie={geometrie}
                    altitude={altitudeDesign}
                    camera={camera}
                    tailleCelluleM={tailleCelluleM}
                    wrapperRef={wrapperRef}
                  />
                )}
              </Fragment>
            )
          })}
          {etiquettesCommuns.map((e) =>
            createElement('pixiText', {
              key: `commun-${e.id}`,
              text: e.texte,
              x: e.x,
              y: e.y,
              anchor: { x: 0.5, y: 0 },
              style: STYLES_CONTEXTE.commun,
              eventMode: 'none',
            }),
          )}
          <pixiGraphics draw={drawFlux} eventMode="none" />
          {etiquettesFlux.map((e) =>
            createElement('pixiText', {
              key: `flux-${e.id}`,
              text: e.texte,
              x: e.x,
              y: e.y,
              anchor: { x: 0.5, y: 1 },
              style: { ...STYLE_FLUX, fill: assombrir(e.couleur, 0.8) },
              eventMode: 'none',
            }),
          )}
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
          <pixiGraphics draw={drawBaissieres} eventMode="none" />
          {etiquettesBaissieres.map((e) =>
            createElement('pixiText', {
              key: `baissiere-${e.id}`,
              text: e.texte,
              x: e.x,
              y: e.y,
              anchor: 0.5,
              style: e.detail ? STYLE_REPERE_BAISSIERE : STYLE_BAISSIERE,
              eventMode: 'none',
            }),
          )}
          <pixiGraphics draw={drawBadges} eventMode="none" />
          <pixiGraphics draw={drawAlertes} eventMode="none" />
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
      <HudCanvas
        plan={Boolean(camera.plan)}
        territoire={territoire}
        nbAssocies={scenario.elements.filter((e) => e.provenance).length}
        onAjusterAuTerrain={vueCamera.ajusterAuTerrain}
        onCentrerSurZoneZero={vueCamera.centrerSurZoneZero}
        onTelechargerImage={() => void telechargerImage()}
        onBasculerVuePlan={vueCamera.basculerVuePlan}
      />
      <SourceCadastre />
      <BandeauxCanvas
        scenarioId={scenario.id}
        peutEditer={peutEditer}
        editable={editable}
        vueTerrain={vueTerrain}
        modeFlux={modeFlux}
        fluxSourceId={fluxSourceId}
      />
      <BulleCanvas
        versEcran={(p) =>
          ancrageBulle(p && projeter(p), wrapperRef.current?.clientWidth ?? 0, wrapperRef.current?.clientHeight ?? 0)
        }
      />
      {survol && (
        <FicheSurvol
          element={survol.element}
          x={survol.x}
          y={survol.y}
          largeurCanvas={wrapperRef.current?.clientWidth ?? null}
          type={typesParSlug.get(survol.element.type_catalogue)}
          elements={scenario.elements}
          tailleCelluleM={tailleCelluleM}
          unites={unites}
          territoire={territoire}
          baissiere={baissieresAffichees.find((b) => b.id === survol.element.id)}
        />
      )}
      <AnnotationsCouche
        annotations={scenario.annotations}
        elementsParId={elementsParId}
        camera={camera}
        modifiable={peutEditer && !enCapture}
        onModifier={actions.modifierUneAnnotation}
        onSupprimer={actions.supprimerUneAnnotation}
        onCacher={(a) => actions.basculerAnnotations([a])}
      />
      <SaisieCommentaireFlottante scenario={scenario} />
      {/* Échelles, à tous les paliers et même en lecture : carré de grille
          (si la grille est visible) et barre graduée. Une longueur horizontale
          à l'écran vaut 2·DEMI_LARGEUR px par cellule en plan, √2·DEMI_LARGEUR
          en isométrie (quelle que soit la rotation). */}
      <div className="echelles-canvas">
        {pasGrille > 0 && (
          <EchelleCarre
            zoom={camera.zoom}
            pas={pasGrille}
            tailleCelluleM={tailleCelluleM}
            unites={unites}
            plan={camera.plan}
          />
        )}
        <EchelleBarre
          pxParM={((camera.plan ? 2 : Math.SQRT2) * DEMI_LARGEUR_TUILE * camera.zoom) / tailleCelluleM}
          unites={unites}
          titre={camera.plan ? 'Échelle du plan' : 'Échelle des longueurs horizontales à l’écran'}
        />
      </div>
      <BoussoleNord
        camera={camera}
        rotationTerrainDeg={terrain?.rotation_deg ?? 0}
        onOrienterNord={vueCamera.orienterNord}
      />
      {coordsGps && (
        <div className="coords-gps" title="Coordonnées GPS approximatives du dernier clic">
          <span className="coords-gps-icone">⌖</span> {formatterGps(coordsGps)}
        </div>
      )}
      {menu && (
        <MenuContextuelCanvas
          menu={menu}
          scenario={scenario}
          actions={actions}
          raisonLecture={raisonLecture}
          raisonPlan={raisonPlan({ vueTerrain, tropLoin }, 'coller sur le plan')}
          onFermer={() => setMenu(null)}
        />
      )}
    </div>
  )
}
