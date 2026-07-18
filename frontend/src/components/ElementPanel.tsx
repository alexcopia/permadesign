import { useEffect, useState } from 'react'

import type { ScenarioDetail } from '../api/client'
import { useModifierElement, useSupprimerElement, useTerrain } from '../api/hooks'
import { formatterMesure, mesureGeometrie } from '../canvas/geometrieUtils'
import { ICONES } from '../canvas/iconRegistry'
import { useUIStore } from '../state/uiStore'

export function ElementPanel({ scenario }: { scenario: ScenarioDetail }) {
  const selectionId = useUIStore((s) => s.selectionId)
  const setSelection = useUIStore((s) => s.setSelection)
  const element = scenario.elements.find((e) => e.id === selectionId) ?? null

  const modifier = useModifierElement(scenario.id)
  const supprimer = useSupprimerElement(scenario.id)
  const { data: terrain } = useTerrain(scenario.terrain_id)

  const [nom, setNom] = useState('')
  useEffect(() => {
    setNom(element?.nom ?? '')
  }, [element?.id, element?.nom])

  const rayonAnglesServeur =
    element?.geometrie.type === 'polygone' ? (element.geometrie.rayon_angles ?? 0) : 0
  const [rayonAngles, setRayonAngles] = useState(0)
  useEffect(() => {
    setRayonAngles(rayonAnglesServeur)
  }, [element?.id, rayonAnglesServeur])

  const enregistrerRayonAngles = (valeur: number) => {
    if (!element || element.geometrie.type !== 'polygone') return
    if (valeur !== rayonAnglesServeur) {
      modifier.mutate({
        elementId: element.id,
        data: { geometrie: { ...element.geometrie, rayon_angles: valeur } },
      })
    }
  }

  if (!element) {
    return (
      <aside className="element-panel">
        <h2>Élément</h2>
        <p className="placeholder">Aucun élément sélectionné.</p>
      </aside>
    )
  }

  const enregistrerNom = () => {
    if (nom !== (element.nom ?? '')) {
      modifier.mutate({ elementId: element.id, data: { nom } })
    }
  }

  const mesure = mesureGeometrie(element.geometrie)

  return (
    <aside className="element-panel">
      <h2>Élément</h2>
      <p>
        <strong>{ICONES[element.type_catalogue].libelle}</strong> —{' '}
        {element.primitive_geometrique}
      </p>
      {mesure && (
        <p>
          {mesure.type === 'aire' ? 'Surface' : 'Longueur'} :{' '}
          <strong>{formatterMesure(mesure, terrain?.taille_cellule_m ?? 0.4)}</strong>
        </p>
      )}
      <label>
        Nom
        <input
          value={nom}
          placeholder="(sans nom)"
          onChange={(e) => setNom(e.target.value)}
          onBlur={enregistrerNom}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          }}
        />
      </label>
      {element.type_catalogue === 'mare' && element.geometrie.type === 'polygone' && (
        <label>
          Arrondi des angles ({rayonAngles.toFixed(1)})
          <input
            type="range"
            min={0}
            max={3}
            step={0.1}
            value={rayonAngles}
            onChange={(e) => setRayonAngles(Number(e.target.value))}
            onMouseUp={() => enregistrerRayonAngles(rayonAngles)}
            onTouchEnd={() => enregistrerRayonAngles(rayonAngles)}
            onKeyUp={() => enregistrerRayonAngles(rayonAngles)}
          />
        </label>
      )}
      <button
        type="button"
        className="danger"
        onClick={() => {
          supprimer.mutate(element.id)
          setSelection(null)
        }}
      >
        Supprimer
      </button>
      <p className="hint">Glissez l'élément pour le déplacer, ses poignées pour l'éditer.</p>
    </aside>
  )
}
