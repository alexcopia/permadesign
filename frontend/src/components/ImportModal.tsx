import { useState } from 'react'

import { useQueryClient } from '@tanstack/react-query'

import { api, type ImportRequest, type ImportResultat, type ScenarioDetail } from '../api/client'
import {
  type Analyse,
  analyserFichier,
  MODELE_CSV,
  MODELE_GEOJSON,
} from '../utils/importParsers'

function telechargerModele(nom: string, contenu: string, type: string) {
  const url = URL.createObjectURL(new Blob([contenu], { type }))
  const lien = document.createElement('a')
  lien.href = url
  lien.download = nom
  lien.click()
  URL.revokeObjectURL(url)
}

export function ImportModal({
  scenario,
  onFermer,
}: {
  scenario: ScenarioDetail
  onFermer: () => void
}) {
  const queryClient = useQueryClient()
  const [analyse, setAnalyse] = useState<Analyse | null>(null)
  const [nomFichier, setNomFichier] = useState('')
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [resultat, setResultat] = useState<ImportResultat | null>(null)
  // Source du relevé (défaut : nom du fichier) : avec les identifiants des
  // objets, un réimport de la même source met à jour au lieu de dupliquer.
  const [source, setSource] = useState('')
  const [mode, setMode] = useState<ImportRequest['mode']>('esquisse')

  const invalider = () =>
    queryClient.invalidateQueries({ queryKey: ['scenarios', scenario.id] })

  const chargerFichier = async (fichier: File) => {
    setErreur(null)
    setResultat(null)
    const nom = fichier.name.replace(/\.[^.]+$/, '') // nom sans extension
    setNomFichier(nom)
    setSource(nom)
    try {
      const a = analyserFichier(fichier.name, await fichier.text())
      if (a.elements.length === 0) setErreur('Aucun élément exploitable dans le fichier.')
      setAnalyse(a)
    } catch (e) {
      setAnalyse(null)
      setErreur(e instanceof Error ? `Fichier illisible : ${e.message}` : 'Fichier illisible')
    }
  }

  const lancer = async (requete: ImportRequest | 'permaguild') => {
    setEnCours(true)
    setErreur(null)
    try {
      const res =
        requete === 'permaguild'
          ? await api.importerDepuisPermaguild(scenario.id)
          : await api.importerElements(scenario.id, requete)
      await invalider()
      setResultat(res)
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Import impossible')
    } finally {
      setEnCours(false)
    }
  }

  const nbTypes = analyse?.elements.filter((e) => e.type).length ?? 0
  const nbIdentifies = analyse?.elements.filter((e) => e.id_source).length ?? 0

  return (
    <div className="modal-backdrop" onClick={onFermer}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Importer des éléments</h2>

        {resultat ? (
          <>
            <ul className="import-bilan">
              <li>
                <strong>{resultat.crees.length}</strong> élément(s) créé(s)
              </li>
              {resultat.mis_a_jour.length > 0 && (
                <li>
                  <strong>{resultat.mis_a_jour.length}</strong> élément(s) lié(s) mis à jour
                </li>
              )}
              {resultat.releves > 0 && (
                <li>
                  <strong>{resultat.releves}</strong> relevé(s) « vérifié terrain » ajouté(s)
                </li>
              )}
              {resultat.inchanges > 0 && (
                <li>
                  <strong>{resultat.inchanges}</strong> élément(s) déjà à jour
                </li>
              )}
              {resultat.perspective && (
                <li>
                  Perspective « <strong>{resultat.perspective}</strong> »
                </li>
              )}
            </ul>
            {resultat.avertissements.length > 0 && (
              <ul className="import-avertissements">
                {resultat.avertissements.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            )}
            <div className="modal-actions">
              <button type="button" className="primaire" onClick={onFermer}>
                Fermer
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="hint">
              Fichier <strong>GeoJSON</strong> (points, lignes, polygones) ou <strong>CSV</strong>{' '}
              (colonnes lat/lon ou x/y, type, nom). Coordonnées GPS ou grille. Sans type précisé,
              les éléments sont créés en « élément libre » (reclassables ensuite).
            </p>

            <p className="import-modeles">
              Modèles à télécharger :{' '}
              <button
                type="button"
                className="lien-modele"
                onClick={() => telechargerModele('modele-import.csv', MODELE_CSV, 'text/csv')}
              >
                CSV
              </button>
              {' · '}
              <button
                type="button"
                className="lien-modele"
                onClick={() =>
                  telechargerModele('modele-import.geojson', MODELE_GEOJSON, 'application/geo+json')
                }
              >
                GeoJSON
              </button>
            </p>

            <input
              type="file"
              accept=".geojson,.json,.csv"
              onChange={(e) => e.target.files?.[0] && chargerFichier(e.target.files[0])}
            />

            {analyse && analyse.elements.length > 0 && (
              <>
                <p className="import-apercu">
                  {analyse.elements.length} élément(s) — coordonnées{' '}
                  <strong>{analyse.systeme === 'gps' ? 'GPS' : 'grille'}</strong>, dont {nbTypes}{' '}
                  typé(s) et {analyse.elements.length - nbTypes} libre(s) ; {nbIdentifies}{' '}
                  identifié(s) (colonne id).
                </p>
                <div className="import-options">
                  <label>
                    Source
                    <input
                      value={source}
                      onChange={(e) => setSource(e.target.value)}
                      placeholder="ex. Relevé RTK mars 2027"
                      title="Avec les identifiants des objets, réimporter la même source met à jour les éléments liés au lieu de les dupliquer"
                    />
                  </label>
                  <div className="bascule">
                    <button
                      type="button"
                      className={mode === 'esquisse' ? 'actif' : ''}
                      onClick={() => setMode('esquisse')}
                      title="Crée ou met à jour la géométrie de conception"
                    >
                      Conception
                    </button>
                    <button
                      type="button"
                      className={mode === 'releve_terrain' ? 'actif' : ''}
                      onClick={() => setMode('releve_terrain')}
                      title="Positions réelles : relevé « vérifié terrain » des éléments liés (l'esquisse est conservée)"
                    >
                      Relevé terrain
                    </button>
                  </div>
                  {nbIdentifies < analyse.elements.length && (
                    <p className="hint">
                      Les objets sans identifiant sont toujours créés : un réimport les dupliquerait.
                    </p>
                  )}
                </div>
              </>
            )}

            {erreur && <p className="erreur">{erreur}</p>}

            <div className="import-permaguild">
              <button
                type="button"
                onClick={() => lancer('permaguild')}
                disabled={enCours}
                title="Guildes implantées suivies dans PermaGuild : création des guildes absentes du design, relevé terrain des guildes liées (rejouable sans doublon)"
              >
                Synchroniser les guildes implantées (PermaGuild)
              </button>
            </div>

            <div className="modal-actions">
              <button type="button" onClick={onFermer} disabled={enCours}>
                Annuler
              </button>
              <button
                type="button"
                className="primaire"
                disabled={enCours || !analyse || analyse.elements.length === 0}
                onClick={() =>
                  analyse &&
                  lancer({
                    ...analyse,
                    mode,
                    source: source.trim() || null,
                    perspective_nom: source.trim() || nomFichier || null,
                  })
                }
              >
                {enCours ? 'Import…' : 'Importer'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
