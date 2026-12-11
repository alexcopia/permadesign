import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { api, type ScenarioDetail } from '../api/client'
import { useDefinirScenarioReference, useDupliquerScenario, useScenarios } from '../api/hooks'
import { useHistorique } from '../state/historique'
import { useUIStore } from '../state/uiStore'
import type { EditionScenario } from '../state/useVerrouEdition'
import { useQueryClient } from '@tanstack/react-query'
import { AideModal } from './AideModal'
import { ImportModal } from './ImportModal'
import { MenuApplications } from './MenuApplications'
import { MenuProfil } from './MenuProfil'
import { PartageModal } from './PartageModal'
import { RapportModal } from './RapportModal'

// En-tête persistant du canvas (spec 12.15). Allégé : seuls le verrou d'édition,
// l'annuler/rétablir et le partage restent à plat ; les actions plus rares
// (dupliquer, point de contrôle, export ERP, import, rapport, vue géométrie)
// sont regroupées dans un menu « ⋯ ».

export function ScenarioHeader({
  scenario,
  nbSignalements,
  edition,
  onOuvrirParametres,
}: {
  scenario: ScenarioDetail
  nbSignalements: number
  edition: EditionScenario
  onOuvrirParametres: () => void
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: scenarios } = useScenarios(scenario.terrain_id)
  const dupliquer = useDupliquerScenario(scenario.id)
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

  const signaler = (texte: string) => {
    setMessage(texte)
    setTimeout(() => setMessage(null), 6000)
  }

  const dupliquerScenario = () => {
    const nom = window.prompt('Nom de la copie ?', `${scenario.nom} (copie)`)
    if (nom) {
      dupliquer.mutate(nom, { onSuccess: (copie) => navigate(`/scenarios/${copie.id}`) })
    }
  }

  const pointDeControle = async () => {
    const point = await api.creerPointDeControle(scenario.id)
    signaler(
      point.cree
        ? `Point de contrôle enregistré (${point.commit})`
        : 'État inchangé — aucun nouveau point de contrôle',
    )
  }

  const exporterErp = async () => {
    const resultat = await api.exporterVersErp(scenario.id)
    queryClient.invalidateQueries({ queryKey: ['scenarios', scenario.id] })
    signaler(
      `Export ERP : ${resultat.creations.length} création(s), ${resultat.mises_a_jour.length} mise(s) à jour, ${resultat.archivages.length} archivage(s)`,
    )
  }

  return (
    <header className="scenario-header">
      <button
        type="button"
        className="btn-icone"
        onClick={basculerPanneaux}
        aria-pressed={panneauxMasques}
        title={panneauxMasques ? 'Afficher les panneaux latéraux' : 'Masquer les panneaux latéraux'}
      >
        ☰
      </button>
      <Link to="/" className="btn-icone btn-accueil" title="Accueil — mes terrains" aria-label="Accueil">
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <path
            d="M3 9.5 10 3.5l7 6M5 8.5V16h10V8.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </Link>
      <strong className="app-titre">PermaDesign</strong>
      <select
        value={scenario.id}
        onChange={(e) => navigate(`/scenarios/${e.target.value}`)}
        className="selecteur-scenario"
      >
        {(scenarios ?? [{ id: scenario.id, nom: scenario.nom }]).map((s) => (
          <option key={s.id} value={s.id}>
            {'est_reference' in s && s.est_reference ? `★ ${s.nom}` : s.nom}
          </option>
        ))}
      </select>

      <span className="separateur" />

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

      <button type="button" title="Annuler (Ctrl+Z)" disabled={!peutAnnuler} onClick={() => void annuler()}>
        ↶
      </button>
      <button type="button" title="Rétablir (Ctrl+Y)" disabled={!peutRefaire} onClick={() => void refaire()}>
        ↷
      </button>

      <span className="flexible" />

      {message && <span className="toast">{message}</span>}

      <button
        type="button"
        className="badge-signalements"
        onClick={() => setPanneau('signalements')}
        title="Signalements en attente"
      >
        ⚠ {nbSignalements}
      </button>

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
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOuvert(false)
                  dupliquerScenario()
                }}
              >
                Dupliquer le scénario
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={!edition.enDesign}
                title="Snapshot JSON canonique versionné en git"
                onClick={() => {
                  setMenuOuvert(false)
                  void pointDeControle()
                }}
              >
                Point de contrôle
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={!edition.enDesign || !scenario.est_reference}
                title={
                  scenario.est_reference
                    ? 'Créer / mettre à jour les objets ERP de ce scénario'
                    : 'Seul le scénario de référence du terrain (★) est exporté vers l’ERP'
                }
                onClick={() => {
                  setMenuOuvert(false)
                  void exporterErp()
                }}
              >
                Exporter vers l'ERP
              </button>
              {edition.estProprietaire && !scenario.est_reference && (
                <button
                  type="button"
                  role="menuitem"
                  title="Le scénario de référence est le seul exporté vers l’ERP ; les variantes restent synchronisées avec PermaGuild"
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
        title="Paramètres du terrain"
        aria-label="Paramètres du terrain"
      >
        ⚙
      </button>

      <MenuApplications />

      <MenuProfil />

      {importOuvert && <ImportModal scenario={scenario} onFermer={() => setImportOuvert(false)} />}
      {rapportOuvert && <RapportModal scenario={scenario} onFermer={() => setRapportOuvert(false)} />}
      {partageOuvert && <PartageModal scenario={scenario} onFermer={() => setPartageOuvert(false)} />}
      {aideOuverte && <AideModal onFermer={() => setAideOuverte(false)} />}
    </header>
  )
}
