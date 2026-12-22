import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { api, type FluxCreate } from '../api/client'
import {
  useCatalogue,
  useCreerFlux,
  useScenario,
  useScenarioVersion,
  useSignalements,
  useTerrain,
  useTypesFlux,
} from '../api/hooks'
import { IsoCanvas } from '../canvas/IsoCanvas'
import { editableDeLoin, vueTropLoin } from '../canvas/lod'
import { commandeCreation, useHistoriqueStore } from '../state/historique'
import { type PanneauLateral, useUIStore } from '../state/uiStore'
import { useBaissieres } from '../canvas/useBaissieres'
import { useVerrouEdition } from '../state/useVerrouEdition'
import { useCalqueSols } from '../state/calqueSols'
import { useSolsModifiables } from '../state/droitsSols'
import { appliquerCalqueSols } from '../utils/sols'
import { type ContexteEdition, messageEditionElement, raisonLecture } from '../utils/messageEdition'
import { appliquerVisibiliteLocale } from '../utils/visibiliteLocale'
import { AvancementCalcul } from './AvancementCalcul'
import { BarreConstruction } from './BarreConstruction'
import { BarreRessources } from './BarreRessources'
import { DashboardPanel } from './DashboardPanel'
import { ElementPanel } from './ElementPanel'
import { IconeOnglet } from './IconeOnglet'
import { FluxPanel } from './FluxPanel'
import { LayersPanel } from './LayersPanel'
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
  { cle: 'signalements', libelle: 'Signal.', titre: 'Signalements' },
  { cle: 'tableau_bord', libelle: 'Indicateurs', titre: 'Indicateurs légers' },
  { cle: 'notation', libelle: 'Notation', titre: 'Notation du design' },
]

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
  const { data: typesFlux } = useTypesFlux()
  const creerFlux = useCreerFlux(id)
  const enregistrerHist = useHistoriqueStore((s) => s.enregistrer)

  const creerFluxHist = async (data: FluxCreate) => {
    const cree = await creerFlux.mutateAsync(data)
    enregistrerHist(
      commandeCreation(
        'Création de flux',
        () => api.supprimerFlux(cree.id),
        () => api.restaurerFlux(id, cree),
      ),
    )
  }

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
  const { affiche: solsAffiches, solSelectionne } = useCalqueSols(scenarioServeur)
  const solsModifiables = useSolsModifiables(scenarioServeur?.terrain_id ?? 0)
  const scenario = useMemo(() => {
    if (!scenarioServeur) return scenarioServeur
    const visibles = edition.enDesign ? scenarioServeur : appliquerVisibiliteLocale(scenarioServeur, visibiliteLocale)
    return appliquerCalqueSols(visibles, solsAffiches)
  }, [scenarioServeur, edition.enDesign, visibiliteLocale, solsAffiches])

  const { signalements: baissieresSignalees } = useBaissieres(scenario, terrain)

  const [parametresOuverts, setParametresOuverts] = useState(false)
  const [fluxEnCreation, setFluxEnCreation] = useState<{ source: number; destination: number } | null>(null)

  useEffect(() => {
    // Le cadrage caméra sur l'emprise du terrain est géré par IsoCanvas.
    setSelection([])
    setSelectionFlux(null)
    desarmerOutil()
    setModeFlux(false)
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
  if (error || !scenario) return <p className="page-message">Scénario introuvable.</p>

  const fluxSelectionne = scenario.flux.find((f) => f.id === selectionFluxId) ?? null
  const version = scenario.version_consultee ?? null
  // Une version ne montre que son instantané : pas d'indicateurs, signalements
  // ni notation (calculés sur l'état actuel).
  const onglets = version ? ONGLETS.filter((o) => o.cle === 'element' || o.cle === 'calques') : ONGLETS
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
  const typeSelection = scenario.elements.find((e) => e.id === selectionIds[0])?.type_catalogue
  const contexteEdition: ContexteEdition = {
    versionConsultee: version !== null,
    enDesign: edition.enDesign,
    peutDemander: edition.peutDemander,
    estProprietaire: edition.estProprietaire,
    editeurActif: edition.editeurActif?.nom ?? null,
    solProtege: solSelectionne && !solsModifiables,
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
      />
      {version && (
        <div className="bandeau-version" role="status">
          <span className="version-badge">v{version.version}</span>
          Version « {version.nom} » du{' '}
          {new Date(version.cree_le).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}
          {version.auteur ? ` par ${version.auteur}` : ''} — lecture seule.
          <Link to={`/scenarios/${scenario.id}`} className="bouton-lien">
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
        {!panneauxMasques && !version && <BarreRessources scenario={scenario} nbSignalements={nbSignalements} />}
        {moteur3D ? (
          <Suspense fallback={<div className="canvas-wrapper" />}>
            <Carte3D
              scenario={scenario}
              catalogue={catalogue}
              onExtremitesFlux={(source, destination) => setFluxEnCreation({ source, destination })}
              editable={edition.enDesign}
              raisonLecture={raisonLecture(contexteEdition)}
            />
          </Suspense>
        ) : (
          <IsoCanvas
            scenario={scenario}
            catalogue={catalogue}
            signalements={signalementsAffiches}
            onExtremitesFlux={(source, destination) => setFluxEnCreation({ source, destination })}
            editable={edition.enDesign}
            raisonLecture={raisonLecture(contexteEdition)}
          />
        )}
        {edition.enDesign && !panneauxMasques && (
          <BarreConstruction
            catalogue={catalogue}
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
                  scenario={scenario}
                  catalogue={catalogue}
                  peutEditer={edition.enDesign && !contexteEdition.solProtege}
                  messageEdition={messageEditionElement(contexteEdition)}
                />
              ))}
            {panneauAffiche === 'calques' && (
              <LayersPanel
                scenario={scenario}
                catalogue={catalogue}
                peutEditer={peutEditer}
                  masquageEnregistre={edition.enDesign}
              />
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

      {fluxEnCreation && (
        <div className="modal-backdrop" onClick={() => setFluxEnCreation(null)}>
          <div className="modal modal-flux" onClick={(e) => e.stopPropagation()}>
            <h2>Type de flux</h2>
            <p className="hint">
              {nomElement(scenario, fluxEnCreation.source)} →{' '}
              {nomElement(scenario, fluxEnCreation.destination)}
            </p>
            <div className="choix-flux">
              {(typesFlux ?? []).map((t) => (
                <button
                  key={t.slug}
                  type="button"
                  onClick={() => {
                    void creerFluxHist({
                      type_flux_id: t.slug,
                      source_id: fluxEnCreation.source,
                      destination_id: fluxEnCreation.destination,
                      quantite_unite: t.unite_defaut,
                    })
                    setFluxEnCreation(null)
                  }}
                >
                  {t.libelle}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const champ = (e.target as HTMLFormElement).elements.namedItem('libre') as HTMLInputElement
                if (champ.value.trim()) {
                  void creerFluxHist({
                    type_flux_libre: champ.value.trim(),
                    source_id: fluxEnCreation.source,
                    destination_id: fluxEnCreation.destination,
                  })
                  setFluxEnCreation(null)
                }
              }}
            >
              <input name="libre" placeholder="…ou texte libre" />
              <button type="submit">Créer</button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

function nomElement(
  scenario: { elements: { id: number; nom: string | null; type_catalogue: string }[] },
  id: number,
) {
  const e = scenario.elements.find((el) => el.id === id)
  return e?.nom || e?.type_catalogue || `#${id}`
}
