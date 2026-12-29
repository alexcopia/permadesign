import { useState } from 'react'
import { Link } from 'react-router-dom'

import type { ScenarioDetail } from '../api/client'
import { useCreerVersion, useEstDesigner, usePropositionVersion, useVersions } from '../api/hooks'
import { useSuffixeTerritoire } from '../state/contexteTerritoire'
import { LivraisonModal } from './LivraisonModal'

// Versions d'un scénario : instantanés immuables, nommés et numérotés, pour
// suivre les évolutions d'un projet client. Création (rôle éditeur) et
// historique, avec les exports de chaque version vers l'ERP.
export function VersionsModal({
  scenario,
  peutCreer,
  onFermer,
}: {
  scenario: ScenarioDetail
  peutCreer: boolean
  onFermer: () => void
}) {
  const suffixe = useSuffixeTerritoire()
  const estDesigner = useEstDesigner()
  const { data: versions } = useVersions(scenario.id)
  const { data: proposition } = usePropositionVersion(scenario.id)
  const creer = useCreerVersion(scenario.id, scenario.terrain_id)
  const [nom, setNom] = useState('')
  // Numéro saisi ; null = numéro proposé par le serveur (suit la dernière version).
  const [numeroSaisi, setNumeroSaisi] = useState<string | null>(null)
  const numero = numeroSaisi ?? proposition?.version ?? ''
  const [description, setDescription] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  // Version à exporter (fenêtre d'export ouverte depuis l'historique).
  const [aLivrer, setALivrer] = useState<number | null>(null)

  const valider = () => {
    if (!nom.trim()) return
    setErreur(null)
    creer.mutate(
      { nom: nom.trim(), version: numero.trim() || undefined, description: description.trim() || undefined },
      {
        onSuccess: (v) => {
          setMessage(`Version ${v.version} « ${v.nom} » enregistrée.`)
          setNom('')
          setNumeroSaisi(null)
          setDescription('')
        },
        onError: (e) => setErreur(e instanceof Error ? e.message : 'Enregistrement impossible'),
      },
    )
  }

  return (
    <div className="modal-backdrop" onClick={onFermer}>
      <div className="modal modal-versions" onClick={(e) => e.stopPropagation()}>
        <h2>Versions de « {scenario.nom} »</h2>
        {scenario.version_origine && (
          <p className="hint">
            Dérivé de la version {scenario.version_origine.version} « {scenario.version_origine.nom} ».
          </p>
        )}

        {peutCreer && !scenario.version_consultee && (
          <form
            className="version-formulaire"
            onSubmit={(e) => {
              e.preventDefault()
              valider()
            }}
          >
            <h3>Nouvelle version</h3>
            <div className="version-ligne">
              <label className="version-numero">
                Version
                <input value={numero} onChange={(e) => setNumeroSaisi(e.target.value)} placeholder="1.0" />
              </label>
              <label className="version-nom">
                Nom
                <input
                  value={nom}
                  onChange={(e) => setNom(e.target.value)}
                  placeholder="Avant-projet présenté au client"
                />
              </label>
            </div>
            <label>
              Description
              <input value={description} onChange={(e) => setDescription(e.target.value)} />
            </label>
            {proposition?.inchangee_depuis && (
              <p className="hint">Rien n’a changé depuis la version {proposition.inchangee_depuis}.</p>
            )}
            {erreur && <p className="erreur">{erreur}</p>}
            {message && <p className="succes">{message}</p>}
            <div className="modal-actions">
              <button type="submit" className="primaire" disabled={!nom.trim() || creer.isPending}>
                Enregistrer la version
              </button>
            </div>
            <p className="hint">
              Une version est un instantané immuable : elle ne suit plus les modifications du scénario.
            </p>
          </form>
        )}

        <h3>Historique</h3>
        {versions?.length === 0 && <p className="placeholder">Aucune version enregistrée.</p>}
        <ol className="versions-liste">
          {[...(versions ?? [])].reverse().map((v) => (
            <li key={v.id} className={scenario.version_consultee?.id === v.id ? 'consultee' : undefined}>
              <span className="version-badge">v{v.version}</span>
              <div className="version-corps">
                <strong>{v.nom}</strong>
                {v.origine === 'derivation' && <span className="badge-public">base de dérivation</span>}
                {v.description && <p>{v.description}</p>}
                {v.livraisons.map((l) => (
                  <span key={l.id} className="version-livraison" title={l.livrable_id ?? undefined}>
                    Exportée : {l.habitat_libelle}
                    {l.indice ? `, indice ${l.indice}` : ''} ·{' '}
                    {new Date(l.livre_le).toLocaleDateString('fr-FR', { dateStyle: 'medium' })}
                  </span>
                ))}
                <span className="hint">
                  {new Date(v.cree_le).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}
                  {v.auteur ? ` · ${v.auteur}` : ''}
                </span>
              </div>
              {peutCreer && estDesigner && (
                <button
                  type="button"
                  className="bouton-lien"
                  onClick={() => setALivrer(v.id)}
                  title="Exporter cette version vers un habitat de l’ERP"
                >
                  Exporter…
                </button>
              )}
              {scenario.version_consultee?.id === v.id ? (
                <span className="hint">affichée</span>
              ) : (
                <Link
                  to={`/scenarios/${scenario.id}/versions/${v.id}${suffixe}`}
                  className="bouton-lien"
                  onClick={onFermer}
                  title="Ouvrir cette version en lecture seule"
                >
                  Ouvrir
                </Link>
              )}
            </li>
          ))}
        </ol>
        <div className="modal-actions">
          <button type="button" onClick={onFermer}>
            Fermer
          </button>
        </div>
      </div>
      {aLivrer !== null && (
        <div onClick={(e) => e.stopPropagation()}>
          <LivraisonModal scenario={scenario} versionInitiale={aLivrer} onFermer={() => setALivrer(null)} />
        </div>
      )}
    </div>
  )
}
