import { useState } from 'react'

import type { Catalogue, ScenarioDetail } from '../api/client'
import { RechercheBarre } from '../cadre/BarreApplication'
import { useUIStore } from '../state/uiStore'
import { nomAffiche } from '../utils/baissieres'

const MAX_RESULTATS = 12

// Recherche d'éléments du scénario (nom, repère d'une baissière, type) depuis la barre d'application :
// le choix sélectionne l'élément et recentre la carte dessus.
export function RechercheElements({
  scenario,
  catalogue,
}: {
  scenario: ScenarioDetail
  catalogue: Catalogue
}) {
  const [texte, setTexte] = useState('')
  const [indice, setIndice] = useState(0)
  const setSelection = useUIStore((s) => s.setSelection)
  const demanderCentrage = useUIStore((s) => s.demanderCentrage)

  const libelles = new Map(catalogue.types.map((t) => [t.slug, t.libelle]))
  const couleurs = new Map(
    catalogue.types.map((t) => [t.slug, String((t.icone as Record<string, unknown>)?.couleur ?? '#8d8577')]),
  )
  const requete = texte.trim().toLowerCase()
  const resultats = requete
    ? scenario.elements
        .filter((e) => {
          const type = libelles.get(e.type_catalogue) ?? e.type_catalogue
          return nomAffiche(e, '').toLowerCase().includes(requete) || type.toLowerCase().includes(requete)
        })
        .slice(0, MAX_RESULTATS)
    : []

  const choisir = (id: number) => {
    setSelection([id])
    demanderCentrage({ type: 'element', id })
    setTexte('')
    setIndice(0)
  }

  return (
    <RechercheBarre
      valeur={texte}
      onChange={(v) => {
        setTexte(v)
        setIndice(0)
      }}
      placeholder="Rechercher un élément du scénario"
      onValider={() => resultats[indice] && choisir(resultats[indice].id)}
    >
      {requete && (
        <ul className="recherche-resultats" role="listbox">
          {resultats.length === 0 && <li className="placeholder">Aucun élément ne correspond.</li>}
          {resultats.map((e, i) => (
            <li key={e.id}>
              <button
                type="button"
                className={i === indice ? 'actif' : ''}
                onMouseEnter={() => setIndice(i)}
                onClick={() => choisir(e.id)}
              >
                <span className="swatch" style={{ backgroundColor: couleurs.get(e.type_catalogue) }} />
                {nomAffiche(e, libelles.get(e.type_catalogue))}
                <small>{libelles.get(e.type_catalogue) ?? e.type_catalogue}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </RechercheBarre>
  )
}
