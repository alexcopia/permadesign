import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { api, type ScenarioDetail } from '../api/client'
import { useDupliquerScenario, useScenarios } from '../api/hooks'
import { useHistorique } from '../state/historique'
import { useUIStore } from '../state/uiStore'
import type { EditionScenario } from '../state/useVerrouEdition'
import { useQueryClient } from '@tanstack/react-query'
import { ImportModal } from './ImportModal'
import { MenuProfil } from './MenuProfil'
import { PartageModal } from './PartageModal'
import { RapportModal } from './RapportModal'

// En-tête persistant du canvas (spec 12.15) : bascule directe entre scénarios,
// dupliquer / nouveau / export ERP, bascule esquisse-terrain (12.5).

export function ScenarioHeader({
  scenario,
  nbSignalements,
  edition,
}: {
  scenario: ScenarioDetail
  nbSignalements: number
  edition: EditionScenario
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: scenarios } = useScenarios(scenario.terrain_id)
  const dupliquer = useDupliquerScenario(scenario.id)
  const { annuler, refaire, peutAnnuler, peutRefaire } = useHistorique(scenario.id)

  const vueGeometrie = useUIStore((s) => s.vueGeometrie)
  const setVueGeometrie = useUIStore((s) => s.setVueGeometrie)
  const unites = useUIStore((s) => s.unites)
  const setUnites = useUIStore((s) => s.setUnites)
  const setPanneau = useUIStore((s) => s.setPanneau)

  const [message, setMessage] = useState<string | null>(null)
  const [rapportOuvert, setRapportOuvert] = useState(false)
  const [importOuvert, setImportOuvert] = useState(false)
  const [partageOuvert, setPartageOuvert] = useState(false)

  const signaler = (texte: string) => {
    setMessage(texte)
    setTimeout(() => setMessage(null), 6000)
  }

  return (
    <header className="scenario-header">
      <Link to="/">← Terrains</Link>
      <select
        value={scenario.id}
        onChange={(e) => navigate(`/scenarios/${e.target.value}`)}
        className="selecteur-scenario"
      >
        {(scenarios ?? [{ id: scenario.id, nom: scenario.nom }]).map((s) => (
          <option key={s.id} value={s.id}>
            {s.nom}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => {
          const nom = window.prompt('Nom de la copie ?', `${scenario.nom} (copie)`)
          if (nom) {
            dupliquer.mutate(nom, { onSuccess: (copie) => navigate(`/scenarios/${copie.id}`) })
          }
        }}
      >
        Dupliquer
      </button>

      <span className="separateur" />

      {/* Verrou d'édition : un seul éditeur actif à la fois. */}
      {edition.enDesign ? (
        <div className="mode-edition actif">
          <span className="badge-mode design">✎ Design</span>
          <button type="button" onClick={() => void edition.passerEnLecture()}>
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
        <button type="button" className="primaire" onClick={() => void edition.prendreLaMain()}>
          {edition.editeurActif ? 'Reprendre la main' : 'Prendre la main'}
        </button>
      )}

      <span className="separateur" />

      <button type="button" title="Annuler (Ctrl+Z)" disabled={!peutAnnuler} onClick={() => void annuler()}>
        ↶
      </button>
      <button type="button" title="Rétablir (Ctrl+Y)" disabled={!peutRefaire} onClick={() => void refaire()}>
        ↷
      </button>

      <span className="separateur" />

      <div className="bascule">
        <button
          type="button"
          className={vueGeometrie === 'esquisse' ? 'actif' : ''}
          onClick={() => setVueGeometrie('esquisse')}
        >
          Esquisse
        </button>
        <button
          type="button"
          className={vueGeometrie === 'terrain' ? 'actif' : ''}
          onClick={() => setVueGeometrie('terrain')}
        >
          Vérifié terrain
        </button>
      </div>

      <span className="separateur" />

      <button
        type="button"
        disabled={!edition.enDesign}
        onClick={async () => {
          const point = await api.creerPointDeControle(scenario.id)
          signaler(`Point de contrôle committé (${point.commit})`)
        }}
        title="Snapshot JSON canonique versionné en git"
      >
        Point de contrôle
      </button>
      <button
        type="button"
        disabled={!edition.enDesign}
        onClick={async () => {
          const resultat = await api.exporterVersErp(scenario.id)
          queryClient.invalidateQueries({ queryKey: ['scenarios', scenario.id] })
          signaler(
            `Export ERP : ${resultat.creations.length} création(s), ${resultat.mises_a_jour.length} mise(s) à jour, ${resultat.archivages.length} archivage(s)`,
          )
        }}
      >
        Exporter vers l'ERP
      </button>
      <button
        type="button"
        disabled={!edition.enDesign}
        onClick={() => setImportOuvert(true)}
        title="Importer des éléments depuis un fichier (GeoJSON/CSV) ou PermaGuild"
      >
        Importer
      </button>
      {importOuvert && (
        <ImportModal scenario={scenario} onFermer={() => setImportOuvert(false)} />
      )}
      <button
        type="button"
        onClick={() => setRapportOuvert(true)}
        title="Télécharger le rapport de design (ODT)"
      >
        ⤓ Rapport
      </button>
      {rapportOuvert && (
        <RapportModal scenario={scenario} onFermer={() => setRapportOuvert(false)} />
      )}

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
      <div className="bascule">
        <button
          type="button"
          className={unites === 'metrique' ? 'actif' : ''}
          onClick={() => setUnites('metrique')}
        >
          m
        </button>
        <button
          type="button"
          className={unites === 'imperial' ? 'actif' : ''}
          onClick={() => setUnites('imperial')}
        >
          ft
        </button>
      </div>

      {edition.estProprietaire && (
        <button
          type="button"
          onClick={() => setPartageOuvert(true)}
          title="Partager ce scénario"
        >
          Partager{scenario.visibilite === 'public' ? ' · public' : ''}
        </button>
      )}
      {partageOuvert && (
        <PartageModal scenario={scenario} onFermer={() => setPartageOuvert(false)} />
      )}

      <MenuProfil />
    </header>
  )
}
