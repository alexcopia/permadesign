import type { CameraControls } from '@react-three/drei'
import { Line } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react'
import { type Camera, PerspectiveCamera } from 'three'

import type { BilanModele, Catalogue, ReliefTerrain, ScenarioDetail, Terrain } from '../api/client'
import {
  useElementsAvecRessources,
  useEtatCommentairesElements,
  useImporterRelief,
  useModeleTerrain,
  useRelief,
  useTerrain,
} from '../api/hooks'
import { estVisiteur } from '../api/token'
import { BasculeCadastre, SourceCadastre } from '../canvas/BasculeCadastre'
import { BasculeCommentaires } from '../canvas/BasculeCommentaires'
import { BasculeAssocies } from '../canvas/BasculeAssocies'
import { BasculeAlertes } from '../canvas/BasculeAlertes'
import { BasculeRessources } from '../canvas/BasculeRessources'
import { BasculeSols } from '../canvas/BasculeSols'
import { EchelleBarre } from '../canvas/EchelleBarre'
import { ancrageBulle } from '../canvas/bulle'
import { calculerEmprise, contourParcelle, sommetsSol } from '../canvas/emprise'
import { pointDansPolygone } from '../canvas/hitTest'
import { FicheSurvol } from '../canvas/FicheSurvol'
import { BandeauxCanvas, BulleCanvas } from '../canvas/HudCanvas'
import { COULEUR_CONTOUR_ZONE } from '../canvas/iconRegistry'
import { MenuContextuelCanvas } from '../canvas/MenuContextuelCanvas'
import { MenuVue } from '../canvas/MenuVue'
import type { Point2D } from '../canvas/projection'
import { useBaissieres } from '../canvas/useBaissieres'
import { SaisieCommentaireFlottante } from '../components/Commentaires'
import { useUIStore } from '../state/uiStore'
import { formatterGps } from '../utils/geo'
import { raisonPlan } from '../utils/messageEdition'
import { estTerritoire } from '../utils/territoire'
import { BasculeMoteur } from './BasculeMoteur'
import { ElementsDrapes } from './ElementsDrapes'
import { creerTextureRonde } from './textures3d'
import { COULEUR_DEBLAI, COULEUR_REMBLAI } from './materiauSol'
import { agrandissement, altitudeGrille, draperPolyligne, grilleVersScene, pasDrapage, reliefProjete, type RepereScene } from './relief'
import {
  CanvasCarte,
  INCLINAISON_DEFAUT,
  LegendeRelief,
  SelecteurExageration,
  SolRelief,
  type TailleCanvas,
} from './sceneCommune'
import { cadrerSurPoints, versTuples } from './camera'
import { SurcouchesEdition3D } from './SurcouchesEdition3D'
import { useInteractions3D } from './useInteractions3D'

interface Props {
  scenario: ScenarioDetail
  catalogue: Catalogue
  onExtremitesFlux: (sourceId: number, destinationId: number) => void
  // Faux en mode viewer / sans le verrou d'édition : lecture seule.
  editable?: boolean
  // Pourquoi l'édition est impossible (menu contextuel) ; null = stylo tenu.
  raisonLecture?: string | null
}

// Carte 3D : relief réel du terrain (MNT IGN), grille de conception drapée,
// parcelle et éléments drapés. Relief « projeté » = relief initial
// (préexistant, jamais modifié) + modelé des ouvrages du scénario (mares,
// fossés, baissières, terrassements…), avec teinte déblai / remblai et bilan.
// Navigation : voir CanvasCarte. Édition : mêmes gestes qu'en 2D, le pointeur
// étant posé sur le relief (useInteractions3D).
export function Carte3D({ scenario, catalogue, onExtremitesFlux, editable = true, raisonLecture = null }: Props) {
  const { data: terrain } = useTerrain(scenario.terrain_id)
  const { data: reliefInitial, isLoading } = useRelief(scenario.terrain_id)
  // Version consultée : le modelé courant ne lui correspond pas (même en cache),
  // relief initial seul.
  const idsRessources = useElementsAvecRessources(scenario)
  const etatsCommentaires = useEtatCommentairesElements(scenario)
  const baissieres = useBaissieres(scenario, terrain)
  const { data: modeleActuel } = useModeleTerrain(scenario.id, !scenario.version_consultee)
  const modele = scenario.version_consultee ? undefined : modeleActuel
  const [vueInitiale, setVueInitiale] = useState(false)
  const [deblaiRemblai, setDeblaiRemblai] = useState(true)
  const importer = useImporterRelief(scenario.terrain_id)
  const exageration = useUIStore((s) => s.exagerationRelief)
  const controlsRef = useRef<CameraControls>(null)
  const cameraRef = useRef<Camera>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const unites = useUIStore((s) => s.unites)
  const modeFlux = useUIStore((s) => s.modeFlux)
  const fluxSourceId = useUIStore((s) => s.fluxSourceId)
  const vueTerrain = useUIStore((s) => s.vueGeometrie) === 'terrain'
  const texture = useMemo(creerTextureRonde, [])
  useEffect(() => () => texture.dispose(), [texture])
  const [plan, setPlan] = useState(false)
  const [tailleCanvas, setTailleCanvas] = useState<TailleCanvas>({ largeur: 0, hauteur: 0 })
  const pxParM = useEchellePlan(plan, controlsRef, cameraRef, tailleCanvas.hauteur)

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

  const interactions = useInteractions3D({
    scenario,
    catalogue,
    terrain,
    relief: relief ?? null,
    rs,
    wrapperRef,
    cameraRef,
    controlsRef,
    taille: tailleCanvas,
    editable,
    onExtremitesFlux,
    cadrerTerrain: () => cadrer(true),
  })
  const { survol, menu, pointClique, rectangle } = interactions

  const basculerPlan = () => {
    const c = controlsRef.current
    if (!c) return
    void c.rotatePolarTo(plan ? INCLINAISON_DEFAUT : 0, true)
    setPlan(!plan)
  }

  return (
    <div
      ref={wrapperRef}
      className={`canvas-wrapper carte3d${interactions.outilArme && interactions.peutEditer ? ' pose' : ''}`}
      {...interactions.gestionnaires}
    >
      <CanvasCarte controlsRef={controlsRef} onTaille={setTailleCanvas}>
        <PontCamera cameraRef={cameraRef} />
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
            <ElementsDrapes
              scenario={scenario}
              catalogue={catalogue}
              relief={relief ?? null}
              rs={rs}
              remplacement={interactions.geoTemporaire}
              texture={texture}
              idsRessources={idsRessources}
              etatsCommentaires={etatsCommentaires}
              baissieres={baissieres}
            />
            <SurcouchesEdition3D
              scenario={scenario}
              territoire={estTerritoire(terrain)}
              relief={relief ?? null}
              rs={rs}
              selection={interactions.selectionPrincipale}
              peutEditer={interactions.remodelable}
              outilArme={interactions.outilArme}
              typeOutil={
                interactions.outilArme ? interactions.typesParSlug.get(interactions.outilArme.type) : undefined
              }
              traceEnCours={interactions.traceEnCours}
              curseurMonde={interactions.curseurMonde}
              texture={texture}
            />
          </>
        )}
      </CanvasCarte>

      <div className="canvas-outils-vue canvas-outils-droite">
        <MenuVue />
      </div>
      <div className="canvas-outils-vue">
        <BasculeMoteur />
        {!estVisiteur() && (
          <>
            <BasculeRessources />
            <BasculeCommentaires />
            <BasculeAlertes />
          </>
        )}
        <BasculeSols />
        <BasculeCadastre />
        <BasculeAssocies territoire={estTerritoire(terrain)} nb={scenario.elements.filter((e) => e.provenance).length} />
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
      <SourceCadastre />
      {projete && modele && <BilanModeleEncart bilan={modele.bilan} />}
      {pxParM != null && (
        <div className="echelles-canvas carte3d">
          <EchelleBarre pxParM={pxParM} unites={unites} titre="Échelle du plan (au niveau du centre de la vue)" />
        </div>
      )}
      <BandeauxCanvas
        scenarioId={scenario.id}
        peutEditer={interactions.peutEditer}
        editable={editable}
        vueTerrain={vueTerrain}
        modeFlux={modeFlux}
        fluxSourceId={fluxSourceId}
      />
      <BulleCanvas
        versEcran={(p) => ancrageBulle(p && interactions.projecteur()(p), tailleCanvas.largeur, tailleCanvas.hauteur)}
      />
      {rectangle && (
        <div
          className="rectangle-selection-3d"
          style={{
            left: Math.min(rectangle.a.x, rectangle.b.x),
            top: Math.min(rectangle.a.y, rectangle.b.y),
            width: Math.abs(rectangle.b.x - rectangle.a.x),
            height: Math.abs(rectangle.b.y - rectangle.a.y),
          }}
        />
      )}
      {survol && (
        <FicheSurvol
          element={survol.element}
          x={survol.x}
          y={survol.y}
          largeurCanvas={wrapperRef.current?.clientWidth ?? null}
          type={interactions.typesParSlug.get(survol.element.type_catalogue)}
          elements={scenario.elements}
          tailleCelluleM={interactions.tailleCelluleM}
          unites={unites}
          baissiere={baissieres.descriptions.get(survol.element.id)}
          territoire={estTerritoire(terrain)}
        />
      )}
      {pointClique && (
        <div className="coords-gps" title="Coordonnées GPS approximatives et altitude du dernier clic">
          <span className="coords-gps-icone">⌖</span> {formatterGps(pointClique)}
          {pointClique.altitude != null &&
            ` · ${pointClique.altitude.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} m`}
        </div>
      )}
      <SaisieCommentaireFlottante scenario={scenario} />
      {menu && (
        <MenuContextuelCanvas
          menu={menu}
          scenario={scenario}
          actions={interactions.actions}
          raisonLecture={raisonLecture}
          raisonPlan={raisonPlan({ vueTerrain, tropLoin: false }, 'coller sur le plan')}
          onFermer={() => interactions.setMenu(null)}
        />
      )}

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

// Expose la caméra de la scène aux interactions (hors du Canvas).
function PontCamera({ cameraRef }: { cameraRef: RefObject<Camera | null> }) {
  const camera = useThree((s) => s.camera)
  useEffect(() => {
    cameraRef.current = camera
  }, [camera, cameraRef])
  return null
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
    () => versTuples(draperPolyligne(sommets, relief, rs, true, pasDrapage(relief), 0.06 * agrandissement(rs))),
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

// Échelle de la vue plan 3D (caméra à la verticale) : pixels par mètre au sol,
// au centre de la vue (hauteur visible = 2·distance·tan(fov/2)). Nulle en
// perspective, où l'échelle varie avec la profondeur.
function useEchellePlan(
  plan: boolean,
  controlsRef: RefObject<CameraControls | null>,
  cameraRef: RefObject<Camera | null>,
  hauteurPx: number,
): number | null {
  const [pxParM, setPxParM] = useState<number | null>(null)
  useEffect(() => {
    const c = controlsRef.current
    if (!plan || !c || hauteurPx <= 0) {
      setPxParM(null)
      return
    }
    const maj = () => {
      const camera = cameraRef.current
      const fov = camera instanceof PerspectiveCamera ? camera.fov : 40
      const valeur = hauteurPx / (2 * c.distance * Math.tan((fov * Math.PI) / 360))
      // Pas de rendu pour des variations imperceptibles.
      setPxParM((v) => (v != null && Math.abs(v - valeur) / valeur < 0.005 ? v : valeur))
    }
    maj()
    c.addEventListener('update', maj)
    return () => c.removeEventListener('update', maj)
  }, [plan, controlsRef, cameraRef, hauteurPx])
  return pxParM
}
