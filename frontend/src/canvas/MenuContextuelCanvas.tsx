import type { ScenarioDetail } from '../api/client'
import { useCatalogue } from '../api/hooks'
import { useUIStore } from '../state/uiStore'
import { ZONE_SOL } from '../utils/sols'
import { estContexte, TERRAIN_INTEGRE } from '../utils/territoire'
import { MenuElement } from './MenuElement'
import type { Point2D } from './projection'
import { useActionBaissieres } from './useActionBaissieres'
import { useActionRelief } from './useActionRelief'
import type { ActionsCanvas } from './useActionsCanvas'

// Cible du menu contextuel (clic droit dans l'emprise), positionné dans le
// wrapper du canvas. elementId/fluxId null = clic sur terrain vide (coller).
export interface CibleMenu {
  x: number
  y: number
  monde: Point2D
  elementId: number | null
  fluxId: number | null
}

// Relie le menu contextuel aux actions historisées du canvas.
export function MenuContextuelCanvas({
  menu,
  scenario,
  actions,
  raisonLecture,
  raisonPlan,
  onFermer,
}: {
  menu: CibleMenu
  scenario: ScenarioDetail
  actions: ActionsCanvas
  // En lecture (sans le stylo), les actions de conception (dont annoter : les
  // annotations sont du design) sont grisées ; copier, commenter et afficher /
  // cacher les annotations restent possibles.
  raisonLecture: string | null
  // Vue terrain ou zoom éloigné : seul coller, qui vise un point du plan, est grisé.
  raisonPlan: string | null
  onFermer: () => void
}) {
  const pressePapierVide = useUIStore((s) => s.pressePapier.length === 0)
  const { elementId, fluxId } = menu
  const element = elementId != null ? scenario.elements.find((e) => e.id === elementId) : undefined
  const { data: catalogue } = useCatalogue()
  const typeElement = catalogue?.types.find((t) => t.slug === element?.type_catalogue)
  const protection = element ? actions.protection(element) : null
  const raisonElement = raisonLecture ?? protection
  // Élément d'une autre carte : rien de ce scénario ne peut s'y rattacher.
  const associe = element?.provenance != null
  const raisonConception = raisonLecture ?? (associe ? protection : null)
  const actionEcoulement = useActionRelief(element, scenario, actions, raisonConception)
  const actionBaissieres = useActionBaissieres(element, scenario, raisonConception)
  const actionRelief = actionEcoulement ?? actionBaissieres
  // Annotations de l'élément visé (bascule affichage).
  const annotations =
    elementId != null ? scenario.annotations.filter((a) => a.element_id === elementId) : []
  const typeGeo = element?.geometrie.type
  // Action réservée à un clic sur un élément.
  const surElement = (action: (id: number) => void) => () => {
    if (elementId != null) action(elementId)
  }

  return (
    <MenuElement
      x={menu.x}
      y={menu.y}
      elementId={elementId}
      fluxId={fluxId}
      perspectives={scenario.perspectives}
      pressePapierVide={pressePapierVide}
      raisonLecture={raisonConception}
      raisonCopie={associe || element?.type_catalogue === TERRAIN_INTEGRE ? protection : null}
      raisonElement={raisonElement}
      raisonPlan={raisonLecture ?? raisonPlan}
      commentable={scenario.version_consultee == null && !associe}
      raisonCommentaire={associe ? protection : null}
      onCommenter={surElement((id) =>
        useUIStore.getState().setSaisieCommentaire({ elementId: id, x: menu.x, y: menu.y }),
      )}
      onCopier={() => {
        if (element) useUIStore.getState().copier([element])
      }}
      onColler={() => actions.collerA(menu.monde)}
      onAnnoter={surElement(actions.annoter)}
      onTexture={surElement((id) => {
        const store = useUIStore.getState()
        store.setSelection([id])
        store.setPanneau('element')
        store.setDemandeTexture(true)
      })}
      actionRelief={actionRelief}
      estSurface={
        element?.type_catalogue !== ZONE_SOL &&
        !estContexte(typeElement) &&
        (typeGeo === 'polygone' || typeGeo === 'cercle' || typeGeo === 'ellipse')
      }
      aAnnotation={annotations.length > 0}
      annotationAffichee={annotations.some((a) => a.visible)}
      onBasculerAnnotation={() => actions.basculerAnnotations(annotations)}
      onAjouter={(perspectiveId) => {
        if (elementId != null) actions.ajouterAPerspective(perspectiveId, elementId)
      }}
      onRetirer={(perspectiveId) => {
        if (elementId != null) actions.retirerDePerspective(perspectiveId, elementId)
      }}
      onSupprimer={surElement((id) => {
        actions.supprimer([id])
        useUIStore.getState().setSelection([])
      })}
      onSupprimerFlux={() => {
        if (fluxId == null) return
        actions.supprimerUnFlux(fluxId)
        useUIStore.getState().setSelectionFlux(null)
      }}
      onFermer={onFermer}
    />
  )
}
