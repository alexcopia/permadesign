import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import {
  useCatalogue,
  useScenario,
  useScenarioVersion,
  useSignalements,
  useTerrain,
} from '../api/hooks'
import { IsoCanvas } from '../canvas/IsoCanvas'
import { editableDeLoin, vueTropLoin } from '../canvas/lod'
import { useCalqueAssocies } from '../state/calqueAssocies'
import { useOuvrirTerrain, useSuffixeTerritoire } from '../state/contexteTerritoire'
import { useCreerFluxHistorise } from '../state/creationFlux'
import { useHistoriqueStore } from '../state/historique'
import { filtrePerspective, isoler } from '../state/perspectivesTerritoire'
import { type PanneauLateral, useUIStore } from '../state/uiStore'
import { useBaissieres } from '../canvas/useBaissieres'
import { useVerrouEdition } from '../state/useVerrouEdition'
import { useCalqueSols } from '../state/calqueSols'
import { useSolsModifiables } from '../state/droitsSols'
import { appliquerCalqueSols } from '../utils/sols'
import { type ContexteEdition, messageEditionElement, raisonLecture } from '../utils/messageEdition'
import { ajouterAssocies, estTerritoire, raisonProtection, TERRAIN_INTEGRE } from '../utils/territoire'
import { appliquerVisibiliteLocale } from '../utils/visibiliteLocale'
import { AvancementCalcul } from './AvancementCalcul'
import { BarreConstruction } from './BarreConstruction'
import { BarreRessources } from './BarreRessources'
import { BarreTerritoire } from './BarreTerritoire'
import { ChoixFlux } from './ChoixFlux'
import { DashboardPanel } from './DashboardPanel'
import { EchangesPanel } from './EchangesPanel'
import { ElementPanel } from './ElementPanel'
import { IconeOnglet } from './IconeOnglet'
import { FluxPanel } from './FluxPanel'
import { IntegrationTerrainsModal } from './IntegrationTerrainsModal'
import { LayersPanel } from './LayersPanel'
import { LegendeTerritoire } from './LegendeTerritoire'
import { NotationPanel } from './NotationPanel'
import { ScenarioHeader } from './ScenarioHeader'
import { FenetreCommentaires } from './Commentaires'
import { SignalementsPanel } from './SignalementsPanel'
import { TerrainSettingsModal } from './TerrainSettingsModal'

// Carte 3D (Three.js) chargée à la demande : pas de coût pour la carte 2D.
const Carte3D = lazy(() => import('../carte3d/Carte3D').then((m) => ({ default: m.Carte3D })))

const ONGLETS: { cle: PanneauLateral; libelle: string; titre: string }[] = [
  { cle: 'element', libelle: 'Élément', titre: 'Fiche de l’élément sélectionné' },
  { cle: 'calques', libelle: 'Perspectives', titre: 'Perspectives (calques)' },
  { cle: 'echanges', libelle: 'Échanges', titre: 'Ressources échangées sur le territoire' },
  { cle: 'signalements', libelle: 'Signal.', titre: 'Signalements' },
  { cle: 'tableau_bord', libelle: 'Indicateurs', titre: 'Indicateurs légers' },
  { cle: 'notation', libelle: 'Notation', titre: 'Notation du design' },
]

// Un territoire n'est ni évalué ni noté comme un design ; un terrain n'échange qu'au
// sein d'un territoire.
const ONGLETS_TERRITOIRE: PanneauLateral[] = ['element', 'calques', 'echanges', 'signalements']
const ONGLETS_VERSION: PanneauLateral[] = ['element', 'calques', 'echanges']

export function ScenarioPage() {
  const { scenarioId, versionId } = useParams()
  const id = Number(scenarioId)
  // Version consultée (lecture seule d'un instantané) ou état actuel.
  const idVersion = versionId ? Number(versionId) : null
  const actuel = useScenario(id, idVersion === null)
  const aLaVersion = useScenarioVersion(id, idVersion)
  const { data: scenarioServeur, isLoading, error } = idVersion === null ? actuel : aLaVersion
  const { data: catalogue } = useCatalogue()
  const { data: signalements } = useSignalements(id)
  const { data: terrain } = useTerrain(scenarioServeur?.terrain_id ?? 0)
  const creerFluxHist = useCreerFluxHistorise(id)

  const setSelection = useUIStore((s) => s.setSelection)
  const setSelectionFlux = useUIStore((s) => s.setSelectionFlux)
  const desarmerOutil = useUIStore((s) => s.desarmerOutil)
  const setModeFlux = useUIStore((s) => s.setModeFlux)
  const panneau = useUIStore((s) => s.panneau)
  const setPanneau = useUIStore((s) => s.setPanneau)
  const panneauEpingle = useUIStore((s) => s.panneauEpingle)
  const basculerEpingle = useUIStore((s) => s.basculerEpingle)
  const selectionFluxId = useUIStore((s) => s.selectionFluxId)
  const selectionIds = useUIStore((s) => s.selectionIds)
  const camera = useUIStore((s) => s.camera)
  const vueGeometrie = useUIStore((s) => s.vueGeometrie)
  const panneauxMasques = useUIStore((s) => s.panneauxMasques)
  const moteur3D = useUIStore((s) => s.moteur3D)
  const edition = useVerrouEdition(scenarioServeur)
  // En lecture, masquer / afficher reste local à l'affichage (non enregistré).
  const visibiliteLocale = useUIStore((s) => s.visibiliteLocale)
  const effacerVisibiliteLocale = useUIStore((s) => s.effacerVisibiliteLocale)
  const { affiche: solsAffiches } = useCalqueSols(scenarioServeur)
  const solsModifiables = useSolsModifiables(scenarioServeur?.terrain_id ?? 0)
  const scenario = useMemo(() => {
    if (!scenarioServeur) return scenarioServeur
    const visibles = edition.enDesign ? scenarioServeur : appliquerVisibiliteLocale(scenarioServeur, visibiliteLocale)
    return appliquerCalqueSols(visibles, solsAffiches)
  }, [scenarioServeur, edition.enDesign, visibiliteLocale, solsAffiches])

  const { signalements: baissieresSignalees } = useBaissieres(scenario, terrain)

  const territoire = estTerritoire(terrain)
  const cleIsolee = useUIStore((s) => s.perspectiveIsolee)
  const accepteIsolee = useMemo(
    () => (territoire && cleIsolee && catalogue ? filtrePerspective(cleIsolee, catalogue) : null),
    [territoire, cleIsolee, catalogue],
  )
  // Ce que montre la carte : le scénario, les éléments venus d'autres cartes, et la
  // seule perspective isolée s'il y en a une.
  const { associes, affiches: associesAffiches } = useCalqueAssocies(scenario, terrain)
  const carte = useMemo(() => {
    if (!scenario) return scenario
    const complete = ajouterAssocies(scenario, associes, associesAffiches)
    return accepteIsolee && cleIsolee ? isoler(complete, cleIsolee, accepteIsolee) : complete
  }, [scenario, associes, associesAffiches, accepteIsolee, cleIsolee])
  const ouvrirTerrain = useOuvrirTerrain(scenario)
  const suffixe = useSuffixeTerritoire()

  // Choix des terrains du territoire : ouvert d'office à sa création (?integrer=1).
  const [params, setParams] = useSearchParams()
  const integration = params.get('integrer') === '1'
  const ouvrirIntegration = (ouvert: boolean) => setParams(ouvert ? { integrer: '1' } : {}, { replace: true })

  const [parametresOuverts, setParametresOuverts] = useState(false)
  const [fluxEnCreation, setFluxEnCreation] = useState<{ source: number; destination: number } | null>(null)

  useEffect(() => {
    // Le cadrage caméra sur l'emprise du terrain est géré par IsoCanvas.
    setSelection([])
    setSelectionFlux(null)
    desarmerOutil()
    setModeFlux(false)
    useUIStore.getState().isolerPerspective(null)
    useHistoriqueStore.getState().reinitialiser()
  }, [id, idVersion, setSelection, setSelectionFlux, desarmerOutil, setModeFlux])

  // Visibilité locale : propre à une consultation ; en prenant le stylo, on
  // retrouve la visibilité enregistrée.
  useEffect(() => {
    effacerVisibiliteLocale()
  }, [id, idVersion, edition.enDesign, effacerVisibiliteLocale])

  // Une sélection ramène le panneau « Élément » par défaut — sauf si le panneau
  // courant est épinglé (l'utilisateur reste alors sur sa vue, ex. Perspectives).
  useEffect(() => {
    if ((selectionFluxId !== null || selectionIds.length > 0) && !panneauEpingle) {
      setPanneau('element')
    }
  }, [selectionFluxId, selectionIds, panneauEpingle, setPanneau])

  if (isLoading || !catalogue)
    return (
      <div className="page-message">
        <p>Chargement…</p>
        <AvancementCalcul scenarioId={id} />
      </div>
    )
  if (error || !scenario || !carte) return <p className="page-message">Scénario introuvable.</p>

  const fluxSelectionne = scenario.flux.find((f) => f.id === selectionFluxId) ?? null
  const version = scenario.version_consultee ?? null
  // Une version ne montre que son instantané : pas d'indicateurs, signalements
  // ni notation (calculés sur l'état actuel).
  const onglets = ONGLETS.filter(
    ({ cle }) =>
      (territoire ? ONGLETS_TERRITOIRE.includes(cle) : cle !== 'echanges') &&
      (!version || ONGLETS_VERSION.includes(cle)),
  )
  const signalementsBaissieres = version ? [] : baissieresSignalees
  const nbSignalements = scenario.nb_signalements_en_attente + signalementsBaissieres.length
  const signalementsAffiches = version ? [] : (signalements ?? [])
  const panneauAffiche = onglets.some((o) => o.cle === panneau) ? panneau : 'element'
  // Édition sur le plan possible uniquement en mode design (droits + verrou), à
  // l'esquisse et à un palier de zoom éditable (2D ; la carte 3D n'a pas de
  // paliers). Les champs de la fiche Élément, eux, ne demandent que le mode design.
  const vueTerrain = vueGeometrie !== 'esquisse'
  const tropLoin = vueTropLoin({ moteur3D, camera })
  const peutEditer = edition.enDesign && !tropLoin && !vueTerrain
  const selection = carte.elements.find((e) => e.id === selectionIds[0])
  const typeSelection = selection?.type_catalogue
  // Un terrain intégré ne se dessine pas ici, mais le propriétaire du territoire
  // renseigne ce qu'il échange.
  const terrainIntegre = typeSelection === TERRAIN_INTEGRE && !selection?.provenance
  const protection = !selection
    ? null
    : terrainIntegre
      ? solsModifiables ? null : 'Seul le propriétaire du territoire renseigne les échanges de ce terrain.'
      : raisonProtection(selection, solsModifiables)
  const peutIntegrer = territoire && solsModifiables && !version
  const contexteEdition: ContexteEdition = {
    versionConsultee: version !== null,
    enDesign: edition.enDesign,
    peutDemander: edition.peutDemander,
    estProprietaire: edition.estProprietaire,
    editeurActif: edition.editeurActif?.nom ?? null,
    protection,
    vueTerrain,
    tropLoin,
    zone: selectionIds.length === 1 && editableDeLoin(catalogue.types.find((t) => t.slug === typeSelection)),
  }
  // Pourquoi la construction est momentanément impossible (barre de construction).
  const raisonLectureSeule =
    vueTerrain
      ? 'Repassez en vue « esquisse » pour construire.'
      : tropLoin
        ? 'De loin, seules les zones se dessinent : zoomez pour construire le reste.'
        : undefined

  return (
    <div className="scenario-layout">
      <ScenarioHeader
        scenario={scenario}
        catalogue={catalogue}
        nbSignalements={nbSignalements}
        edition={edition}
        onOuvrirParametres={() => setParametresOuverts(true)}
        onIntegrer={peutIntegrer ? () => ouvrirIntegration(true) : null}
      />
      {version && (
        <div className="bandeau-version" role="status">
          <span className="version-badge">v{version.version}</span>
          Version « {version.nom} » du{' '}
          {new Date(version.cree_le).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}
          {version.auteur ? ` par ${version.auteur}` : ''} — lecture seule.
          <Link to={`/scenarios/${scenario.id}${suffixe}`} className="bouton-lien">
            Revenir à l’état actuel
          </Link>
        </div>
      )}
      {edition.message && (
        <div className="bandeau-edition" role="status">
          {edition.message}
          <button type="button" onClick={edition.effacerMessage} aria-label="Fermer">
            ×
          </button>
        </div>
      )}
      <div className="scenario-body">
        {/* Scène centrale façon jeu de construction : ressources en haut, carte,
            barre de construction en bas. Mode viewer épuré : pas de catalogue
            hors mode design ; panneaux masquables (hamburger). */}
        <div className="scene-centrale">
        {!panneauxMasques &&
          !version &&
          terrain &&
          (territoire ? (
            <BarreTerritoire scenario={scenario} catalogue={catalogue} nbSignalements={nbSignalements} />
          ) : (
            <BarreRessources scenario={scenario} nbSignalements={nbSignalements} />
          ))}
        <div className="scene-carte">
        {moteur3D ? (
          <Suspense fallback={<div className="canvas-wrapper" />}>
            <Carte3D
              scenario={carte}
              catalogue={catalogue}
              onExtremitesFlux={(source, destination) => setFluxEnCreation({ source, destination })}
              editable={edition.enDesign}
              raisonLecture={raisonLecture(contexteEdition)}
            />
          </Suspense>
        ) : (
          <IsoCanvas
            scenario={carte}
            catalogue={catalogue}
            signalements={signalementsAffiches}
            onExtremitesFlux={(source, destination) => setFluxEnCreation({ source, destination })}
            editable={edition.enDesign}
            raisonLecture={raisonLecture(contexteEdition)}
            onOuvrirTerrain={ouvrirTerrain}
          />
        )}
        {territoire && !panneauxMasques && <LegendeTerritoire scenario={carte} catalogue={catalogue} />}
        </div>
        {edition.enDesign && !panneauxMasques && (
          <BarreConstruction
            catalogue={catalogue}
            echelle={terrain?.echelle ?? 'terrain'}
            accepte={accepteIsolee}
            peutEditer={peutEditer}
            zonesSeulement={tropLoin && !vueTerrain}
            solsModifiables={solsModifiables}
            raisonLectureSeule={raisonLectureSeule}
          />
        )}
        </div>
        {!panneauxMasques && (
        <aside className="panneau-lateral fiche-jeu">
          <nav className="onglets">
            {onglets.map((o) => (
              <button
                key={o.cle}
                type="button"
                className={panneauAffiche === o.cle ? 'actif' : ''}
                onClick={() => setPanneau(o.cle)}
                title={o.titre}
              >
                <IconeOnglet cle={o.cle} />
                <span>{o.libelle}</span>
                {o.cle === 'signalements' && nbSignalements > 0 && (
                  <span className="pastille">{nbSignalements}</span>
                )}
              </button>
            ))}
            <button
              type="button"
              className={`onglet-epingle${panneauEpingle ? ' actif' : ''}`}
              onClick={basculerEpingle}
              aria-pressed={panneauEpingle}
              title={
                panneauEpingle
                  ? 'Vue épinglée — la sélection ne rebascule pas sur « Élément »'
                  : 'Épingler cette vue (rester dessus en sélectionnant)'
              }
            >
              📌
            </button>
          </nav>
          <div className="panneau-contenu">
            {panneauAffiche === 'element' &&
              (fluxSelectionne ? (
                <FluxPanel scenario={scenario} flux={fluxSelectionne} />
              ) : (
                <ElementPanel
                  scenario={carte}
                  catalogue={catalogue}
                  peutEditer={edition.enDesign && protection === null}
                  messageEdition={messageEditionElement(contexteEdition)}
                />
              ))}
            {panneauAffiche === 'calques' && (
              <LayersPanel
                scenario={scenario}
                catalogue={catalogue}
                peutEditer={peutEditer}
                masquageEnregistre={edition.enDesign}
                territoire={territoire}
                nbAssocies={associes?.length ?? 0}
                onIntegrer={peutIntegrer ? () => ouvrirIntegration(true) : null}
              />
            )}
            {panneauAffiche === 'echanges' && (
              <EchangesPanel scenario={scenario} catalogue={catalogue} peutEditer={edition.enDesign} />
            )}
            {panneauAffiche === 'signalements' && (
              <SignalementsPanel
                scenario={scenario}
                signalements={signalements ?? []}
                baissieres={signalementsBaissieres}
              />
            )}
            {panneauAffiche === 'tableau_bord' && <DashboardPanel scenario={scenario} />}
            {panneauAffiche === 'notation' && <NotationPanel scenario={scenario} />}
          </div>
        </aside>
        )}
      </div>

      {!version && <FenetreCommentaires scenario={scenario} />}

      {parametresOuverts && terrain && (
        <TerrainSettingsModal terrain={terrain} onClose={() => setParametresOuverts(false)} />
      )}

      {integration && peutIntegrer && terrain && (
        <IntegrationTerrainsModal territoire={terrain} onFermer={() => ouvrirIntegration(false)} />
      )}

      {fluxEnCreation && (
        <ChoixFlux
          scenario={scenario}
          catalogue={catalogue}
          {...fluxEnCreation}
          onCreer={(data) => void creerFluxHist(data)}
          onFermer={() => setFluxEnCreation(null)}
        />
      )}
    </div>
  )
}
