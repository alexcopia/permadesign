// Pilotage de la caméra du canvas : cadrages (terrain, sélection, zone 0),
// bascule vue plan, zoom au centre, animations (boussole, recentrage au
// double-clic) et demandes de centrage posées dans le store par les panneaux.

import { type RefObject, useEffect, useRef } from 'react'

import type { ElementScenario, ScenarioDetail } from '../api/client'
import { useUIStore } from '../state/uiStore'
import { type Contour, type Emprise, pointsEmprise } from './emprise'
import { pointReference, pointsAffichage } from './geometrieUtils'
import { cadrer, type Camera, mondeVersEcran, type Point2D, tournerAutourPoint, zoomerVersPoint } from './projection'

// Animations de caméra (clic boussole, double-clic de recentrage) : même durée
// et même courbe pour une sensation homogène.
const DUREE_ANIM_CAMERA = 420
const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2)

// Translation de caméra amenant le point écran `ecran` au centre du canevas.
function centrerSur(cam: Camera, ecran: Point2D, largeur: number, hauteur: number): Camera {
  return { ...cam, panX: cam.panX + (largeur / 2 - ecran.x), panY: cam.panY + (hauteur / 2 - ecran.y) }
}

// Une carte de territoire se lit du dessus ; le terrain ouvert ensuite retrouve la vue
// d'avant.
function planAOuvrir(territoire: boolean | undefined): boolean {
  const { camera, planAvantTerritoire } = useUIStore.getState()
  if (territoire === undefined) return Boolean(camera.plan)
  if (territoire) {
    if (planAvantTerritoire === null) useUIStore.setState({ planAvantTerritoire: Boolean(camera.plan) })
    return planAvantTerritoire === null ? true : Boolean(camera.plan)
  }
  if (planAvantTerritoire === null) return Boolean(camera.plan)
  useUIStore.setState({ planAvantTerritoire: null })
  return planAvantTerritoire
}

interface Options {
  wrapperRef: RefObject<HTMLDivElement | null>
  scenario: ScenarioDetail
  contourGrille: Contour | null
  emprise: Emprise
  rotationTerrainDeg: number
  zonesPermacoles: ElementScenario[]
  // Un territoire s'ouvre en vue plan ; undefined tant que le terrain n'est pas chargé.
  territoire: boolean | undefined
}

export function useCameraCanvas({
  wrapperRef,
  scenario,
  contourGrille,
  emprise,
  rotationTerrainDeg,
  zonesPermacoles,
  territoire,
}: Options) {
  const camera = useUIStore((s) => s.camera)
  const setCamera = useUIStore((s) => s.setCamera)
  const demandeCentrage = useUIStore((s) => s.demandeCentrage)
  const effacerCentrage = useUIStore((s) => s.effacerCentrage)
  // Animation de caméra en cours (réorientation boussole ou recentrage
  // double-clic) — une nouvelle animation annule la précédente.
  const animationRef = useRef<number | null>(null)

  // Dimensions utiles du canevas, ou null s'il n'est pas encore mesuré.
  const dimensions = () => {
    const w = wrapperRef.current
    return w?.clientWidth && w.clientHeight ? { largeur: w.clientWidth, hauteur: w.clientHeight } : null
  }

  const annulerAnimation = () => {
    if (animationRef.current !== null) {
      cancelAnimationFrame(animationRef.current)
      animationRef.current = null
    }
  }

  const animer = (etape: (progression: number) => void) => {
    annulerAnimation()
    const t0 = performance.now()
    const tick = (maintenant: number) => {
      const p = Math.min(1, (maintenant - t0) / DUREE_ANIM_CAMERA)
      etape(easeInOut(p))
      animationRef.current = p < 1 ? requestAnimationFrame(tick) : null
    }
    animationRef.current = requestAnimationFrame(tick)
  }

  const emprisePoints = () => pointsEmprise(contourGrille, emprise)

  // Dézoome/recadre pour afficher tout le terrain (sans changer de projection
  // ni de rotation — juste le cadrage).
  const ajusterAuTerrain = () => {
    const d = dimensions()
    if (!d) return
    const cam = useUIStore.getState().camera
    setCamera(cadrer(emprisePoints(), d.largeur, d.hauteur, cam.plan))
  }

  // Cadre l'élément (étendu) ou recentre sans changer le zoom (quasi ponctuel).
  const ajusterSurElement = (el: ElementScenario) => {
    const d = dimensions()
    if (!d) return
    const cam = useUIStore.getState().camera
    const pts = pointsAffichage(el.geometrie)
    const xs = pts.map((p) => p[0])
    const ys = pts.map((p) => p[1])
    const etendu = Math.max(...xs) - Math.min(...xs) > 0.5 || Math.max(...ys) - Math.min(...ys) > 0.5
    if (etendu) {
      setCamera(cadrer(pts.map(([x, y]) => ({ x, y })), d.largeur, d.hauteur, cam.plan))
    } else {
      setCamera(centrerSur(cam, mondeVersEcran(pointReference(el.geometrie), cam), d.largeur, d.hauteur))
    }
  }

  // Zoom avant/arrière autour du centre du canevas.
  const zoomerAuCentre = (facteur: number) => {
    const d = dimensions()
    if (!d) return
    const cam = useUIStore.getState().camera
    setCamera(zoomerVersPoint(cam, { x: d.largeur / 2, y: d.hauteur / 2 }, facteur))
  }

  // Bascule vue isométrique ↔ vue plan (orthographique, du dessus) et recadre
  // sur le terrain (échelles différentes, rotation remise à zéro = plan nord en
  // haut, comme un plan classique).
  const basculerVuePlan = () => {
    const plan = !camera.plan
    const d = dimensions()
    if (!d) {
      setCamera({ ...camera, plan, rotation: 0 })
      return
    }
    setCamera(cadrer(emprisePoints(), d.largeur, d.hauteur, plan))
  }

  // Centre la vue sur la zone permacole dont le numéro est le plus proche de 0
  // (cœur du design), en conservant le zoom courant.
  const centrerSurZoneZero = () => {
    const d = dimensions()
    if (!d) return
    const cible = zonesPermacoles
      .filter((z) => z.attributs?.numero_zone != null)
      .reduce<ElementScenario | null>((meilleure, z) => {
        if (!meilleure) return z
        const dz = Math.abs(Number(z.attributs?.numero_zone))
        const dMeilleure = Math.abs(Number(meilleure.attributs?.numero_zone))
        return dz < dMeilleure ? z : meilleure
      }, null)
    if (!cible) return
    // Caméra fraîche (aussi appelable via le raccourci clavier « 0 »).
    const cam = useUIStore.getState().camera
    setCamera(centrerSur(cam, mondeVersEcran(pointReference(cible.geometrie), cam), d.largeur, d.hauteur))
  }

  // Réoriente la vue via la boussole, en pivotant autour du centre du canevas.
  // La cible « nord en haut » dépend de la projection : en vue plan le nord
  // (monde) doit pointer vers le haut, en iso la projection 2:1 impose un
  // décalage de −45°. Si l'on est déjà orienté nord, un nouveau clic bascule au
  // sud (demi-tour) : les clics successifs alternent nord ↔ sud. L'animation
  // (≈420 ms, ease-in-out) donne l'impression de tourner soi-même la carte.
  const orienterNord = () => {
    annulerAnimation()
    const w = wrapperRef.current
    const t = (rotationTerrainDeg * Math.PI) / 180
    // Angle (monde) du vecteur nord : (sin t, −cos t).
    const angleNord = Math.atan2(-Math.cos(t), Math.sin(t))
    const cibleNord = (camera.plan ? -Math.PI / 2 : (-3 * Math.PI) / 4) - angleNord
    // Déjà aligné au nord ? → viser le sud (demi-tour).
    const ecartNord = Math.atan2(Math.sin(camera.rotation - cibleNord), Math.cos(camera.rotation - cibleNord))
    const cible = Math.abs(ecartNord) < 1e-2 ? cibleNord + Math.PI : cibleNord
    // Delta ramené au chemin le plus court (∈ [−π, π]).
    const delta = Math.atan2(Math.sin(cible - camera.rotation), Math.cos(cible - camera.rotation))
    const centre = w ? { x: w.clientWidth / 2, y: w.clientHeight / 2 } : { x: 0, y: 0 }
    if (Math.abs(delta) < 1e-3) {
      setCamera(tournerAutourPoint(camera, centre, delta))
      return
    }
    // On repart toujours de `depart` : le point-monde sous le centre reste fixe
    // pendant toute la rotation (pas de dérive cumulée).
    const depart = camera
    animer((e) => setCamera(tournerAutourPoint(depart, centre, delta * e)))
  }

  // Recentre le canevas sur un point écran (double-clic), en animant le pan avec
  // la même durée/courbe que la rotation de la boussole.
  const animerCentrageSurEcran = (ecran: Point2D) => {
    annulerAnimation()
    const d = dimensions()
    if (!d) return
    const depart = camera
    const arrivee = centrerSur(camera, ecran, d.largeur, d.hauteur)
    animer((e) =>
      setCamera({
        ...depart,
        panX: depart.panX + (arrivee.panX - depart.panX) * e,
        panY: depart.panY + (arrivee.panY - depart.panY) * e,
      }),
    )
  }

  // Cadre la caméra sur l'emprise du terrain, une fois par scénario (et à
  // nouveau quand le contour devient disponible).
  const cleCadrageRef = useRef<string>('')
  useEffect(() => {
    const cle = `${scenario.id}:${contourGrille ? 'parcelle' : 'defaut'}:${territoire}`
    if (cleCadrageRef.current === cle) return
    const d = dimensions()
    if (!d) return
    setCamera(cadrer(emprisePoints(), d.largeur, d.hauteur, planAOuvrir(territoire)))
    cleCadrageRef.current = cle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenario.id, contourGrille, territoire, emprise.minX, emprise.maxX, emprise.minY, emprise.maxY, setCamera])

  // Annule une éventuelle animation de caméra au démontage.
  useEffect(
    () => () => {
      if (animationRef.current !== null) cancelAnimationFrame(animationRef.current)
    },
    [],
  )

  // Recentre le canevas sur l'élément/flux sélectionné depuis le panneau
  // Perspectives (demande posée dans le store, consommée ici — on garde le zoom).
  useEffect(() => {
    if (!demandeCentrage) return
    const d = dimensions()
    if (!d) {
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
    if (cible) setCamera(centrerSur(camera, mondeVersEcran(cible, camera), d.largeur, d.hauteur))
    effacerCentrage()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demandeCentrage])

  return {
    camera,
    setCamera,
    annulerAnimation,
    ajusterAuTerrain,
    ajusterSurElement,
    zoomerAuCentre,
    basculerVuePlan,
    centrerSurZoneZero,
    orienterNord,
    animerCentrageSurEcran,
  }
}
