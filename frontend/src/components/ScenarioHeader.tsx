import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import type { Catalogue, ScenarioDetail } from '../api/client'
import { useDefinirScenarioReference, useEstDesigner, useScenarios, useTerrain } from '../api/hooks'
import { BarreApplication } from '../cadre/BarreApplication'
import { useFilTerrain, useSuffixeTerritoire } from '../state/contexteTerritoire'
import { useHistorique } from '../state/historique'
import { useUIStore } from '../state/uiStore'
import type { EditionScenario } from '../state/useVerrouEdition'
import { estTerritoire } from '../utils/territoire'
import { AideModal } from './AideModal'
import { BoutonCommentairesEntete } from './Commentaires'
import { DescriptionScenarioModal } from './DescriptionScenarioModal'
import { ImportModal } from './ImportModal'
import { LibelleTerrain } from './LibelleTerrain'
import { LivraisonModal } from './LivraisonModal'
import { NouveauScenarioModal } from './NouveauScenarioModal'
import { PartageModal } from './PartageModal'
import { RapportModal } from './RapportModal'
import { RechercheElements } from './RechercheElements'
import { VersionsModal } from './VersionsModal'

// En-tête persistant du canvas (spec 12.15), dans la barre d'application
// commune de la suite (fil terrain › scénario, recherche d'éléments). Allégé : seuls le verrou d'édition,
// l'annuler/rétablir et le partage restent à plat ; les actions plus rares
// (nouveau scénario, versions, export vers l'ERP, import, rapport, vue géométrie)
// sont regroupées dans un menu « ⋯ ».

export function ScenarioHeader({
  scenario,
  catalogue,
  nbSignalements,
  edition,
  onOuvrirParametres,
  onIntegrer,
}: {
  scenario: ScenarioDetail
  catalogue: Catalogue
  nbSignalements: number
  edition: EditionScenario
  onOuvrirParametres: () => void
  // Choisir les terrains du territoire ; nul sur un terrain, ou sans en avoir le droit.
  onIntegrer: (() => void) | null
}) {
  const navigate = useNavigate()
  const estDesigner = useEstDesigner()
  const { data: scenarios } = useScenarios(scenario.terrain_id)
  const { data: terrain } = useTerrain(scenario.terrain_id)
  const definirReference = useDefinirScenarioReference()
  const { annuler, refaire, peutAnnuler, peutRefaire } = useHistorique(scenario.id)

  const panneauxMasques = useUIStore((s) => s.panneauxMasques)
  const basculerPanneaux = useUIStore((s) => s.basculerPanneaux)
  const setPanneau = useUIStore((s) => s.setPanneau)

  const [message, setMessage] = useState<string | null>(null)
  const [rapportOuvert, setRapportOuvert] = useState(false)
  const [importOuvert, setImportOuvert] = useState(false)
  const [partageOuvert, setPartageOuvert] = useState(false)
  const [aideOuverte, setAideOuverte] = useState(false)
  const [menuOuvert, setMenuOuvert] = useState(false)
  const [nouveauOuvert, setNouveauOuvert] = useState(false)
  const [versionsOuvertes, setVersionsOuvertes] = useState(false)
  const [livraisonOuverte, setLivraisonOuverte] = useState(false)
  const [descriptionOuverte, setDescriptionOuverte] = useState(false)

  const signaler = (texte: string) => {
    setMessage(texte)
    setTimeout(() => setMessage(null), 6000)
  }

  const terrainNom = terrain?.nom ?? 'Terrain'
  const territoire = estTerritoire(terrain)
  const suffixe = useSuffixeTerritoire()
  const fil = useFilTerrain(terrain)
  const version = scenario.version_consultee

  return (
    <>
      <BarreApplication
        application="permadesign"
        onMenu={basculerPanneaux}
        menuActif={panneauxMasques}
        titreMenu={panneauxMasques ? 'Afficher les panneaux latéraux' : 'Masquer les panneaux latéraux'}
        filAriane={[
          ...fil,
          {
            libelle: <LibelleTerrain terrain={terrain} />,
            vers: `/terrains/${scenario.terrain_id}${suffixe}`,
            titre: `${terrain ? `${terrain.code} — ` : ''}${terrainNom} : fiche du ${territoire ? 'territoire' : 'terrain'} (délimitation, informations, climat, scénarios)`,
            extensible: true,
          },
          {
            libelle: (
              <select
                value={scenario.id}
                onChange={(e) => navigate(`/scenarios/${e.target.value}${suffixe}`)}
                className="selecteur-scenario"
                title="Changer de scénario"
              >
                {(scenarios ?? [{ id: scenario.id, nom: scenario.nom }]).map((s) => (
                  <option key={s.id} value={s.id}>
                    {'est_reference' in s && s.est_reference ? `★ ${s.nom}` : s.nom}
                  </option>
                ))}
              </select>
            ),
          },
        ]}
        centre={<RechercheElements scenario={scenario} catalogue={catalogue} />}
        actions={
          version ? (
            // Version consultée : lecture seule, seules les versions restent accessibles.
            <button type="button" onClick={() => setVersionsOuvertes(true)} title="Versions du scénario">
              Versions…
            </button>
          ) : (
            <>
              {/* Verrou d'édition : un seul éditeur actif à la fois (qui « tient le stylo »). */}
              {edition.enDesign ? (
                <div className="mode-edition actif">
                  <button
                    type="button"
                    title="Vous tenez le stylo (verrou d'édition)"
                    onClick={() => void edition.passerEnLecture()}
                  >
                    Passer en lecture
                  </button>
                </div>
              ) : !edition.peutDemander ? (
                <span className="badge-mode lecture">👁 Lecture seule</span>
              ) : edition.editeurActif && !edition.estProprietaire ? (
                <span className="badge-mode lecture" title="Édition verrouillée par un autre utilisateur">
                  👁 Édité par {edition.editeurActif.nom}
                </span>
              ) : (
                <button
                  type="button"
                  className={edition.editeurActif ? 'rouge' : 'primaire'}
                  title={
                    edition.editeurActif
                      ? `Reprendre le stylo à ${edition.editeurActif.nom} (préemption propriétaire)`
                      : undefined
                  }
                  onClick={() => void edition.prendreLaMain()}
                >
                  {edition.editeurActif ? 'Préempter' : 'Éditer'}
                </button>
              )}

              <span className="separateur" />

              <button
                type="button"
                title="Annuler (Ctrl+Z)"
                disabled={!peutAnnuler}
                onClick={() => void annuler()}
              >
                ↶
              </button>
              <button
                type="button"
                title="Rétablir (Ctrl+Y)"
                disabled={!peutRefaire}
                onClick={() => void refaire()}
              >
                ↷
              </button>

              <span className="barre-app-sep" />

              {message && <span className="toast">{message}</span>}

              <button
                type="button"
                className="badge-signalements"
                onClick={() => setPanneau('signalements')}
                title="Signalements en attente"
              >
                ⚠ {nbSignalements}
              </button>
              <BoutonCommentairesEntete scenarioId={scenario.id} />

              {edition.estProprietaire && (
                <button type="button" onClick={() => setPartageOuvert(true)} title="Partager ce scénario">
                  Partager{scenario.visibilite === 'public' ? ' · public' : ''}
                </button>
              )}

              {/* Menu des actions moins fréquentes. */}
              <div className="menu-actions">
                <button
                  type="button"
                  className="menu-actions-declencheur"
                  onClick={() => setMenuOuvert((o) => !o)}
                  aria-haspopup="menu"
                  aria-expanded={menuOuvert}
                  title="Plus d'actions"
                >
                  ⋯
                </button>
                {menuOuvert && (
                  <>
                    <div className="menu-profil-fond" onClick={() => setMenuOuvert(false)} />
                    <div className="menu-actions-liste" role="menu">
                      {onIntegrer && (
                        <button
                          type="button"
                          role="menuitem"
                          title="Ajouter ou retirer des terrains sur cette carte"
                          onClick={() => {
                            setMenuOuvert(false)
                            onIntegrer()
                          }}
                        >
                          Terrains du territoire…
                        </button>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        title="Initial (terrain vide) ou dérivé d'un scénario (instantané immuable du scénario de départ)"
                        onClick={() => {
                          setMenuOuvert(false)
                          setNouveauOuvert(true)
                        }}
                      >
                        Nouveau scénario…
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        title="Instantanés immuables, nommés et numérotés, du scénario"
                        onClick={() => {
                          setMenuOuvert(false)
                          setVersionsOuvertes(true)
                        }}
                      >
                        Versions{scenario.derniere_version ? ` (v${scenario.derniere_version})` : ''}…
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={scenario.mon_role === 'viewer'}
                        onClick={() => {
                          setMenuOuvert(false)
                          setDescriptionOuverte(true)
                        }}
                      >
                        Nom et description…
                      </button>
                      {estDesigner && (
                        <button
                          type="button"
                          role="menuitem"
                          disabled={scenario.mon_role === 'viewer'}
                          title={
                            scenario.mon_role === 'viewer'
                              ? 'Export réservé aux éditeurs du scénario'
                              : 'Envoyer une version dans un habitat de l’ERP'
                          }
                          onClick={() => {
                            setMenuOuvert(false)
                            setLivraisonOuverte(true)
                          }}
                        >
                          Exporter vers l’ERP…
                        </button>
                      )}
                      {edition.estProprietaire && !scenario.est_reference && (
                        <button
                          type="button"
                          role="menuitem"
                          title="Repère de travail du terrain (proposé par défaut) ; tout scénario peut être exporté vers l’ERP"
                          onClick={() => {
                            setMenuOuvert(false)
                            definirReference.mutate(scenario.id, {
                              onSuccess: () => signaler('Ce scénario est désormais la référence du terrain'),
                              onError: (e) => signaler(e instanceof Error ? e.message : 'Action refusée'),
                            })
                          }}
                        >
                          Définir comme scénario de référence
                        </button>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        disabled={!edition.enDesign}
                        title="Importer des éléments (GeoJSON/CSV) ou depuis PermaGuild"
                        onClick={() => {
                          setMenuOuvert(false)
                          setImportOuvert(true)
                        }}
                      >
                        Importer…
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        title="Télécharger le rapport de design (ODT)"
                        onClick={() => {
                          setMenuOuvert(false)
                          setRapportOuvert(true)
                        }}
                      >
                        ⤓ Rapport (ODT)
                      </button>
                      <span className="menu-actions-separateur" />
                      <button
                        type="button"
                        role="menuitem"
                        title="Commandes souris/clavier et bonnes pratiques de conception"
                        onClick={() => {
                          setMenuOuvert(false)
                          setAideOuverte(true)
                        }}
                      >
                        Aide
                      </button>
                    </div>
                  </>
                )}
              </div>

              <button
                type="button"
                className="btn-icone"
                onClick={onOuvrirParametres}
                title={territoire ? 'Paramètres du territoire' : 'Paramètres du terrain'}
                aria-label={territoire ? 'Paramètres du territoire' : 'Paramètres du terrain'}
              >
                ⚙
              </button>
            </>
          )
        }
      />
      {importOuvert && <ImportModal scenario={scenario} onFermer={() => setImportOuvert(false)} />}
      {rapportOuvert && <RapportModal scenario={scenario} onFermer={() => setRapportOuvert(false)} />}
      {nouveauOuvert && (
        <NouveauScenarioModal
          terrainId={scenario.terrain_id}
          depuisParDefaut={scenario.id}
          onFermer={() => setNouveauOuvert(false)}
        />
      )}
      {versionsOuvertes && (
        <VersionsModal
          scenario={scenario}
          peutCreer={scenario.mon_role !== 'viewer'}
          onFermer={() => setVersionsOuvertes(false)}
        />
      )}
      {livraisonOuverte && <LivraisonModal scenario={scenario} onFermer={() => setLivraisonOuverte(false)} />}
      {descriptionOuverte && (
        <DescriptionScenarioModal scenario={scenario} onFermer={() => setDescriptionOuverte(false)} />
      )}
      {partageOuvert && <PartageModal scenario={scenario} onFermer={() => setPartageOuvert(false)} />}
      {aideOuverte && <AideModal onFermer={() => setAideOuverte(false)} />}
    </>
  )
}
