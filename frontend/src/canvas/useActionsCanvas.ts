// Actions d'édition du canvas qui modifient le scénario côté serveur, chacune
// enregistrée dans l'historique annuler/rétablir (state/historique.ts).

import { useCallback } from 'react'

import {
  type Annotation,
  type AnnotationUpdate,
  api,
  type ElementCreate,
  type ElementScenario,
  type Geometrie,
  type ScenarioDetail,
} from '../api/client'
import {
  useAjouterElementPerspective,
  useCreerAnnotation,
  useCreerElement,
  useModifierAnnotation,
  useModifierElement,
  useRetirerElementPerspective,
  useSupprimerAnnotation,
  useSupprimerElement,
  useSupprimerFlux,
} from '../api/hooks'
import { commandeCreation, commandeModif, commandeSuppression, useHistoriqueStore } from '../state/historique'
import { useUIStore } from '../state/uiStore'
import { DECALAGE_COPIE, proprietesCopie } from '../utils/copie'
import { cleAnnotation } from '../utils/visibiliteLocale'
import { arrondir, pointReference } from './geometrieUtils'
import { appliquerDefautsTopo } from './poseGeometrie'
import type { Point2D } from './projection'

// `editable` : en tenant le stylo. Sinon, masquer / afficher une annotation
// reste local à l'affichage (utils/visibiliteLocale.ts).
export function useActionsCanvas(scenario: ScenarioDetail, editable: boolean) {
  const creerElement = useCreerElement(scenario.id)
  const modifierElement = useModifierElement(scenario.id)
  const supprimerElement = useSupprimerElement(scenario.id)
  const ajouterElementPerspective = useAjouterElementPerspective(scenario.id)
  const retirerElementPerspective = useRetirerElementPerspective(scenario.id)
  const creerAnnotation = useCreerAnnotation(scenario.id)
  const modifierAnnotation = useModifierAnnotation(scenario.id)
  const supprimerAnnotation = useSupprimerAnnotation(scenario.id)
  const supprimerFlux = useSupprimerFlux(scenario.id)
  const enregistrer = useHistoriqueStore((s) => s.enregistrer)

  // Historise un lot d'éléments créés (annuler = suppression, refaire =
  // restauration avec les mêmes ids).
  const historiserCreations = useCallback(
    (label: string, crees: ElementScenario[]) =>
      enregistrer({
        label,
        annuler: async () => {
          for (const e of crees) await api.supprimerElement(e.id)
        },
        refaire: async () => {
          for (const e of crees) await api.restaurerElement(scenario.id, e)
        },
      }),
    [enregistrer, scenario.id],
  )

  // Crée un élément (valeurs par défaut topo injectées) et l'historise.
  const creer = useCallback(
    async (data: ElementCreate, label = 'Création'): Promise<ElementScenario> => {
      const cree = await creerElement.mutateAsync(appliquerDefautsTopo(data))
      historiserCreations(label, [cree])
      return cree
    },
    [creerElement, historiserCreations],
  )

  // Supprime des éléments (annuler = restauration).
  const supprimer = useCallback(
    (ids: number[]) => {
      const elements = ids
        .map((id) => scenario.elements.find((e) => e.id === id))
        .filter((e): e is ElementScenario => e != null)
      if (elements.length === 0) return
      for (const e of elements) supprimerElement.mutate(e.id)
      enregistrer({
        label: 'Suppression',
        annuler: async () => {
          for (const e of elements) await api.restaurerElement(scenario.id, e)
        },
        refaire: async () => {
          for (const e of elements) await api.supprimerElement(e.id)
        },
      })
    },
    [scenario.elements, scenario.id, supprimerElement, enregistrer],
  )

  // Supprime un flux (annuler = restauration).
  const supprimerUnFlux = useCallback(
    (fluxId: number) => {
      const flux = scenario.flux.find((f) => f.id === fluxId)
      if (!flux) return
      supprimerFlux.mutate(fluxId)
      enregistrer(
        commandeSuppression(
          'Suppression de flux',
          () => api.restaurerFlux(scenario.id, flux),
          () => api.supprimerFlux(fluxId),
        ),
      )
    },
    [scenario.flux, scenario.id, supprimerFlux, enregistrer],
  )

  // Modifie la géométrie d'un élément sans attendre le serveur (ajout ou
  // suppression de sommet).
  const modifierGeometrie = (id: number, avant: Geometrie, apres: Geometrie, label: string) => {
    modifierElement.mutate({ elementId: id, data: { geometrie: apres } })
    enregistrer(
      commandeModif(label, (g: Geometrie) => api.modifierElement(id, { geometrie: g }), avant, apres),
    )
  }

  // Valide une géométrie modifiée par glissement (déplacement, poignée) : attend
  // le serveur, et n'historise que si la géométrie a réellement changé.
  const validerGeometrie = async (id: number, avant: Geometrie, apres: Geometrie, label: string) => {
    await modifierElement.mutateAsync({ elementId: id, data: { geometrie: apres } })
    if (JSON.stringify(avant) !== JSON.stringify(apres)) {
      enregistrer({
        label,
        annuler: async () => {
          await api.modifierElement(id, { geometrie: avant })
        },
        refaire: async () => {
          await api.modifierElement(id, { geometrie: apres })
        },
      })
    }
  }

  // Copie la sélection courante dans le presse-papier (snapshots de propriétés).
  const copierSelection = useCallback(() => {
    const ids = useUIStore.getState().selectionIds
    const aCopier = scenario.elements.filter((e) => ids.includes(e.id))
    if (aCopier.length > 0) useUIStore.getState().copier(aCopier)
  }, [scenario.elements])

  // Colle le presse-papier avec un décalage (dx, dy) et sélectionne les copies.
  const collerAvecDecalage = useCallback(
    async (dx: number, dy: number) => {
      const presse = useUIStore.getState().pressePapier
      const crees: ElementScenario[] = []
      for (const src of presse) crees.push(await creerElement.mutateAsync(proprietesCopie(src, dx, dy)))
      useUIStore.getState().setSelection(crees.map((e) => e.id))
      historiserCreations('Collage', crees)
    },
    [creerElement, historiserCreations],
  )

  // Ctrl+V : une copie indépendante par élément, décalée progressivement à
  // chaque collage pour ne pas empiler les copies.
  const collerPressePapier = useCallback(async () => {
    const { pressePapier, nbCollages } = useUIStore.getState()
    if (pressePapier.length === 0) return
    const decalage = DECALAGE_COPIE * (nbCollages + 1)
    await collerAvecDecalage(decalage, decalage)
    useUIStore.getState().enregistrerCollage()
  }, [collerAvecDecalage])

  // Menu contextuel : colle le presse-papier centré sur `monde`.
  const collerA = async (monde: Point2D) => {
    const presse = useUIStore.getState().pressePapier
    if (presse.length === 0) return
    const refs = presse.map((e) => pointReference(e.geometrie))
    const cx = refs.reduce((s, p) => s + p.x, 0) / refs.length
    const cy = refs.reduce((s, p) => s + p.y, 0) / refs.length
    await collerAvecDecalage(arrondir(monde.x - cx), arrondir(monde.y - cy))
  }

  // --- Annotations --------------------------------------------------------

  const annoter = (elementId: number) => {
    void creerAnnotation.mutateAsync({ elementId }).then((cree) =>
      enregistrer(
        commandeCreation(
          'Annotation',
          () => api.supprimerAnnotation(cree.id),
          () => api.restaurerAnnotation(scenario.id, cree),
        ),
      ),
    )
  }

  const modifierUneAnnotation = (annotationId: number, data: AnnotationUpdate) => {
    const a = scenario.annotations.find((x) => x.id === annotationId)
    modifierAnnotation.mutate({ annotationId, data })
    if (!a) return
    const avant: Record<string, unknown> = {}
    for (const cle of Object.keys(data)) avant[cle] = (a as Record<string, unknown>)[cle]
    enregistrer(commandeModif('Annotation', (d) => api.modifierAnnotation(annotationId, d), avant, data))
  }

  const supprimerUneAnnotation = (annotationId: number) => {
    const a = scenario.annotations.find((x) => x.id === annotationId)
    supprimerAnnotation.mutate(annotationId)
    if (!a) return
    enregistrer(
      commandeSuppression(
        'Suppression d’annotation',
        () => api.restaurerAnnotation(scenario.id, a),
        () => api.supprimerAnnotation(annotationId),
      ),
    )
  }

  // Affiche toutes les annotations de la liste si au moins une est masquée,
  // sinon les masque toutes.
  const basculerAnnotations = (annotations: Annotation[]) => {
    const cible = !annotations.some((a) => a.visible)
    const changees = annotations.filter((a) => a.visible !== cible)
    if (!editable) {
      useUIStore.getState().setVisibiliteLocale(
        changees.map((a) => cleAnnotation(a.id)),
        cible,
      )
      return
    }
    for (const a of changees) modifierAnnotation.mutate({ annotationId: a.id, data: { visible: cible } })
    enregistrer({
      label: cible ? 'Afficher annotation' : 'Cacher annotation',
      annuler: async () => {
        for (const a of changees) await api.modifierAnnotation(a.id, { visible: a.visible })
      },
      refaire: async () => {
        for (const a of changees) await api.modifierAnnotation(a.id, { visible: cible })
      },
    })
  }

  // --- Perspectives -------------------------------------------------------

  const ajouterAPerspective = (perspectiveId: number, elementId: number) => {
    ajouterElementPerspective.mutate({ perspectiveId, elementId })
    enregistrer(
      commandeCreation(
        'Ajout à une perspective',
        () => api.retirerElementPerspective(perspectiveId, elementId),
        () => api.ajouterElementPerspective(perspectiveId, elementId),
      ),
    )
  }

  const retirerDePerspective = (perspectiveId: number, elementId: number) => {
    retirerElementPerspective.mutate({ perspectiveId, elementId })
    enregistrer(
      commandeCreation(
        'Retrait d’une perspective',
        () => api.ajouterElementPerspective(perspectiveId, elementId),
        () => api.retirerElementPerspective(perspectiveId, elementId),
      ),
    )
  }

  return {
    creer,
    supprimer,
    supprimerUnFlux,
    modifierGeometrie,
    validerGeometrie,
    copierSelection,
    collerPressePapier,
    collerA,
    annoter,
    modifierUneAnnotation,
    supprimerUneAnnotation,
    basculerAnnotations,
    ajouterAPerspective,
    retirerDePerspective,
  }
}

export type ActionsCanvas = ReturnType<typeof useActionsCanvas>
