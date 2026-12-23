// Actions d'édition du canvas qui modifient le scénario côté serveur, chacune
// enregistrée dans l'historique annuler/rétablir (state/historique.ts).

import { useQueryClient } from '@tanstack/react-query'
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
  useSupprimerFlux,
} from '../api/hooks'
import { useSolsModifiables } from '../state/droitsSols'
import { genererBaissieres } from '../state/avancementCalcul'
import { signalerEchec, signalerTrace } from '../state/generationBaissieres'
import { commandeCreation, commandeModif, commandeSuppression, useHistoriqueStore } from '../state/historique'
import { restaurerElements, supprimerElements, useSupprimerElements } from '../state/suppressionElements'
import { useUIStore } from '../state/uiStore'
import { ZONE_BAISSIERES } from '../utils/baissieres'
import { DECALAGE_COPIE, proprietesCopie } from '../utils/copie'
import { ZONE_SOL } from '../utils/sols'
import { type Cible, propres, raisonProtection, TERRAIN_INTEGRE } from '../utils/territoire'
import { cleAnnotation } from '../utils/visibiliteLocale'
import { arrondir, pointReference } from './geometrieUtils'
import { vueTropLoin } from './lod'
import { appliquerDefautsTopo } from './poseGeometrie'
import type { Point2D } from './projection'

// `editable` : en tenant le stylo. Sinon, masquer / afficher une annotation
// reste local à l'affichage (utils/visibiliteLocale.ts).
export function useActionsCanvas(scenario: ScenarioDetail, editable: boolean) {
  const creerElement = useCreerElement(scenario)
  const modifierElement = useModifierElement(scenario.id)
  const { mutate: supprimerLot } = useSupprimerElements(scenario)
  const ajouterElementPerspective = useAjouterElementPerspective(scenario.id)
  const retirerElementPerspective = useRetirerElementPerspective(scenario.id)
  const creerAnnotation = useCreerAnnotation(scenario.id)
  const modifierAnnotation = useModifierAnnotation(scenario.id)
  const supprimerAnnotation = useSupprimerAnnotation(scenario.id)
  const supprimerFlux = useSupprimerFlux(scenario.id)
  const enregistrer = useHistoriqueStore((s) => s.enregistrer)
  const queryClient = useQueryClient()
  const solsModifiables = useSolsModifiables(scenario.terrain_id)
  // Stylo mis à part : zones de sol réservées au propriétaire du terrain, terrains
  // intégrés et éléments d'une autre carte intouchables d'ici.
  const protection = useCallback((cible: Cible) => raisonProtection(cible, solsModifiables), [solsModifiables])
  const peutModifier = useCallback((cible: Cible) => protection(cible) === null, [protection])

  // Historise un lot d'éléments créés (annuler = suppression, refaire =
  // restauration avec les mêmes ids).
  const historiserCreations = useCallback(
    (label: string, ids: number[]) => {
      enregistrer(
        commandeCreation(
          label,
          () => supprimerElements(ids),
          () => restaurerElements(ids),
        ),
      )
    },
    [enregistrer],
  )

  // Crée un élément ; une zone de baissières est tracée dans la foulée. Rend les
  // ids créés dans l'ordre où les supprimer (les baissières, puis leur zone).
  const creerAvecSuite = useCallback(
    async (data: ElementCreate): Promise<{ cree: ElementScenario; ids: number[] }> => {
      const cree = await creerElement.mutateAsync(data)
      // Elle disparaîtrait sitôt dessinée.
      if (cree.type_catalogue === ZONE_SOL) useUIStore.getState().setAfficherSols(true)
      if (cree.type_catalogue !== ZONE_BAISSIERES) return { cree, ids: [cree.id] }
      try {
        const resultat = await genererBaissieres(cree.id, false)
        signalerTrace(cree, resultat)
        return { cree, ids: [...resultat.creees, cree.id] }
      } catch (e) {
        // La zone reste : ses réglages permettent de réessayer.
        signalerEchec(cree, e)
        return { cree, ids: [cree.id] }
      } finally {
        void queryClient.invalidateQueries({ queryKey: ['scenarios', scenario.id] })
      }
    },
    [creerElement, queryClient, scenario.id],
  )

  // Crée un élément (valeurs par défaut topo injectées) et l'historise.
  const creer = useCallback(
    async (data: ElementCreate, label = 'Création'): Promise<ElementScenario> => {
      const { cree, ids } = await creerAvecSuite(appliquerDefautsTopo(data))
      historiserCreations(label, ids)
      return cree
    },
    [creerAvecSuite, historiserCreations],
  )

  // Supprime des éléments (annuler = restauration).
  const supprimer = useCallback(
    (ids: number[]): boolean => {
      const existants = ids.filter((id) =>
        scenario.elements.some((e) => e.id === id && peutModifier(e)),
      )
      if (existants.length > 0) {
        supprimerLot(existants)
        return true
      }
      const refuse = scenario.elements.find((e) => ids.includes(e.id))
      const raison = refuse && protection(refuse)
      if (raison) useUIStore.getState().afficherBulle(raison, null)
      return !raison
    },
    [scenario.elements, supprimerLot, peutModifier, protection],
  )

  // Supprime un flux (annuler = restauration).
  const supprimerUnFlux = useCallback(
    (fluxId: number) => {
      const flux = scenario.flux.find((f) => f.id === fluxId)
      if (!flux) return
      supprimerFlux.mutate(fluxId, {
        onSuccess: () => {
          const ui = useUIStore.getState()
          if (vueTropLoin(ui)) ui.afficherBulle('Flux supprimé, Ctrl+Z pour annuler', null)
        },
      })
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

  // Une zone de baissières redessinée ne déplace pas les siennes : on le dit.
  const rappelerRetrace = (id: number, geometrie: Geometrie) => {
    if (scenario.elements.find((e) => e.id === id)?.type_catalogue !== ZONE_BAISSIERES) return
    useUIStore
      .getState()
      .afficherBulle('Zone modifiée : clic droit › « Régénérer les baissières »', pointReference(geometrie))
  }

  // Modifie la géométrie d'un élément sans attendre le serveur (ajout ou
  // suppression de sommet).
  const modifierGeometrie = (id: number, avant: Geometrie, apres: Geometrie, label: string) => {
    modifierElement.mutate({ elementId: id, data: { geometrie: apres } })
    enregistrer(
      commandeModif(label, (g: Geometrie) => api.modifierElement(id, { geometrie: g }), avant, apres),
    )
    rappelerRetrace(id, apres)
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
      rappelerRetrace(id, apres)
    }
  }

  // Copie la sélection courante dans le presse-papier (snapshots de propriétés).
  const copierSelection = useCallback(() => {
    const ids = useUIStore.getState().selectionIds
    const aCopier = propres(scenario.elements).filter((e) => ids.includes(e.id) && e.type_catalogue !== TERRAIN_INTEGRE)
    if (aCopier.length > 0) useUIStore.getState().copier(aCopier)
  }, [scenario.elements])

  // Colle le presse-papier avec un décalage (dx, dy) et sélectionne les copies.
  const collerAvecDecalage = useCallback(
    async (dx: number, dy: number) => {
      const presse = useUIStore.getState().pressePapier.filter(peutModifier)
      if (presse.length === 0) return
      const crees: ElementScenario[] = []
      const ids: number[] = []
      for (const src of presse) {
        const { cree, ids: suite } = await creerAvecSuite(proprietesCopie(src, dx, dy))
        crees.push(cree)
        ids.push(...suite)
      }
      useUIStore.getState().setSelection(crees.map((e) => e.id))
      historiserCreations('Collage', ids)
    },
    [creerAvecSuite, historiserCreations, peutModifier],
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
    protection,
    peutModifier,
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
