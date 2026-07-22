import { useState } from 'react'

import { useQueryClient } from '@tanstack/react-query'

import { api, type ImportRequest, type ScenarioDetail } from '../api/client'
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
  const [resultat, setResultat] = useState<{
    crees: number
    avertissements: string[]
    perspective: string | null
  } | null>(null)

  const invalider = () =>
    queryClient.invalidateQueries({ queryKey: ['scenarios', scenario.id] })

  const chargerFichier = async (fichier: File) => {
    setErreur(null)
    setResultat(null)
    setNomFichier(fichier.name.replace(/\.[^.]+$/, '')) // nom sans extension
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
      setResultat({
        crees: res.crees.length,
        avertissements: res.avertissements,
        perspective: res.perspective ?? null,
      })
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Import impossible')
    } finally {
      setEnCours(false)
    }
  }

  const nbTypes = analyse?.elements.filter((e) => e.type).length ?? 0

  return (
    <div className="modal-backdrop" onClick={onFermer}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Importer des éléments</h2>

        {resultat ? (
          <>
            <p>
              <strong>{resultat.crees}</strong> élément(s) importé(s)
              {resultat.perspective ? (
                <>
                  {' '}
                  dans la perspective « <strong>{resultat.perspective}</strong> »
                </>
              ) : null}
              .
            </p>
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
              <p className="import-apercu">
                {analyse.elements.length} élément(s) — coordonnées{' '}
                <strong>{analyse.systeme === 'gps' ? 'GPS' : 'grille'}</strong>, dont {nbTypes}{' '}
                typé(s) et {analyse.elements.length - nbTypes} libre(s).
              </p>
            )}

            {erreur && <p className="erreur">{erreur}</p>}

            <div className="import-permaguild">
              <button
                type="button"
                onClick={() => lancer('permaguild')}
                disabled={enCours}
                title="Importer un exemple depuis une application de type PermaGuild"
              >
                Importer depuis PermaGuild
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
                  analyse && lancer({ ...analyse, perspective_nom: nomFichier || null })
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
