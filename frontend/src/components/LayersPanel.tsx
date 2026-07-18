import type { Catalogue, ElementScenario, ScenarioDetail } from '../api/client'
import { useModifierElement, useRegrouperElements } from '../api/hooks'
import { useUIStore } from '../state/uiStore'

// Panneau de calques (spec 12.3) : arborescence reflétant la hiérarchie ELT,
// visibilité par nœud, sans cascade automatique vers les enfants.

export function LayersPanel({
  scenario,
  catalogue,
}: {
  scenario: ScenarioDetail
  catalogue: Catalogue
}) {
  const selectionIds = useUIStore((s) => s.selectionIds)
  const setSelection = useUIStore((s) => s.setSelection)
  const modifier = useModifierElement(scenario.id)
  const regrouper = useRegrouperElements(scenario.id)

  const typesParSlug = new Map(catalogue.types.map((t) => [t.slug, t]))
  const enfantsPar = new Map<number | null, ElementScenario[]>()
  for (const element of scenario.elements) {
    const cle = element.parent_id ?? null
    enfantsPar.set(cle, [...(enfantsPar.get(cle) ?? []), element])
  }

  const rendreNoeud = (element: ElementScenario, profondeur: number) => {
    const enfants = enfantsPar.get(element.id) ?? []
    const type = typesParSlug.get(element.type_catalogue)
    return (
      <li key={element.id}>
        <div
          className={`calque-ligne${selectionIds.includes(element.id) ? ' actif' : ''}`}
          style={{ paddingLeft: `${profondeur * 14}px` }}
        >
          <button
            type="button"
            className="calque-oeil"
            title={element.visible ? 'Masquer' : 'Afficher'}
            onClick={() =>
              modifier.mutate({ elementId: element.id, data: { visible: !element.visible } })
            }
          >
            {element.visible ? '●' : '○'}
          </button>
          <button type="button" className="calque-nom" onClick={() => setSelection([element.id])}>
            {element.nom || type?.libelle || element.type_catalogue}
            {element.categorie_erp === 'ELT' && ' (ELT)'}
            {element.terrain_id != null && ' (préexistant)'}
          </button>
        </div>
        {enfants.length > 0 && (
          <ul className="calques-liste">{enfants.map((e) => rendreNoeud(e, profondeur + 1))}</ul>
        )}
      </li>
    )
  }

  const racines = (enfantsPar.get(null) ?? []).filter((e) => !typesParSlug.get(e.type_catalogue)?.est_zone)
  const zones = (enfantsPar.get(null) ?? []).filter((e) => typesParSlug.get(e.type_catalogue)?.est_zone)

  return (
    <div>
      <h2>Calques</h2>
      {selectionIds.length >= 2 && (
        <button
          type="button"
          className="primaire"
          onClick={() => regrouper.mutate({ elementIds: selectionIds, nom: 'Groupe' })}
        >
          Regrouper en ELT ({selectionIds.length})
        </button>
      )}
      <h3>Éléments</h3>
      <ul className="calques-liste">{racines.map((e) => rendreNoeud(e, 0))}</ul>
      <h3>Zones</h3>
      <ul className="calques-liste">{zones.map((e) => rendreNoeud(e, 0))}</ul>
    </div>
  )
}
