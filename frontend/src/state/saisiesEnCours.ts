// Valeurs saisies que le serveur n'a pas fini de prendre en compte (enregistrement,
// puis recalcul du terrassement ou des baissières). Gardées hors de la fiche : elles
// restent affichées si on la quitte et y revient, et ses champs sont grisés d'ici là.

import type { QueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { create } from 'zustand'

import type { ElementScenario, ElementUpdate, ScenarioDetail } from '../api/client'

// En deçà, rien n'est grisé : la plupart des modifications sont immédiates.
const DELAI_GRISE_MS = 300

interface Saisie {
  valeurs: ElementUpdate
  // Champs modifiés : « nom », ou « attributs.largeur_m ».
  champs: string[]
  // Tous les champs dépendent du calcul (retracé d'une zone).
  toute: boolean
  grisee: boolean
}

const useSaisies = create<{ parElement: Record<number, Saisie[]> }>(() => ({ parElement: {} }))
const AUCUNE: Saisie[] = []

const modifierSaisies = (elementId: number, f: (saisies: Saisie[]) => Saisie[]) =>
  useSaisies.setState(({ parElement }) => {
    const { [elementId]: avant = AUCUNE, ...reste } = parElement
    const apres = f(avant)
    return { parElement: apres.length > 0 ? { ...reste, [elementId]: apres } : reste }
  })

// L'élément tel que saisi : les dernières valeurs d'abord.
function avecSaisies<T extends ElementScenario | undefined>(element: T, saisies: Saisie[]): T {
  if (!element || saisies.length === 0) return element
  return Object.assign({}, element, ...saisies.map((s) => s.valeurs)) as T
}

function champsModifies(avant: ElementScenario | undefined, valeurs: ElementUpdate): string[] {
  const { attributs, ...autres } = valeurs
  const anciens = avant?.attributs ?? {}
  const cles = Object.keys({ ...anciens, ...attributs })
  return [
    ...Object.keys(autres),
    ...(attributs ? cles.filter((c) => (anciens[c] ?? null) !== (attributs[c] ?? null)).map((c) => `attributs.${c}`) : []),
  ]
}

// Retient une saisie ; la fonction rendue l'oublie.
export function retenirSaisie(
  avant: ElementScenario | undefined,
  elementId: number,
  valeurs: ElementUpdate,
  toute = false,
): () => void {
  const actuel = avecSaisies(avant, useSaisies.getState().parElement[elementId] ?? AUCUNE)
  let saisie: Saisie = { valeurs, champs: champsModifies(actuel, valeurs), toute, grisee: toute }
  modifierSaisies(elementId, (s) => [...s, saisie])
  const minuterie = setTimeout(() => {
    const ancienne = saisie
    saisie = { ...ancienne, grisee: true }
    modifierSaisies(elementId, (s) => s.map((x) => (x === ancienne ? saisie : x)))
  }, DELAI_GRISE_MS)
  return () => {
    clearTimeout(minuterie)
    modifierSaisies(elementId, (s) => s.filter((x) => x !== saisie))
  }
}

export const elementEnCache = (queryClient: QueryClient, scenarioId: number, elementId: number) =>
  queryClient
    .getQueryData<ScenarioDetail>(['scenarios', scenarioId])
    ?.elements.find((e) => e.id === elementId)

// Attend que le scénario affiché soit relu, donc recalculé, sans relancer la lecture en
// cours. Une autre modification peut la remplacer : on attend alors la suivante.
export async function attendreRelecture(queryClient: QueryClient, scenarioId: number): Promise<void> {
  const filtre = { queryKey: ['scenarios', scenarioId], exact: true, type: 'active' } as const
  for (let essai = 0; essai < 20 && queryClient.isFetching(filtre) > 0; essai++) {
    await queryClient.refetchQueries(filtre, { cancelRefetch: false })
  }
}

export interface SaisieEnCours {
  // Élément avec les valeurs saisies à la place de celles du serveur.
  element: ElementScenario
  // Tout est en attente du calcul (retracé de l'élément, ou de sa zone).
  toute: boolean
  // Champ à griser.
  enCalcul: (champ: string) => boolean
}

export function useSaisieEnCours(element: ElementScenario): SaisieEnCours {
  const saisies = useSaisies((s) => s.parElement[element.id] ?? AUCUNE)
  const duGroupe = useSaisies((s) => (element.parent_id == null ? AUCUNE : (s.parElement[element.parent_id] ?? AUCUNE)))
  return useMemo(() => {
    const grises = new Set(saisies.filter((s) => s.grisee).flatMap((s) => s.champs))
    return {
      element: avecSaisies(element, saisies),
      toute: [...saisies, ...duGroupe].some((s) => s.toute),
      enCalcul: (champ) => grises.has(champ),
    }
  }, [element, saisies, duGroupe])
}

// La zone est-elle en train d'être retracée ?
export const useRetraceEnCours = (zoneId: number | undefined): boolean =>
  useSaisies((s) => zoneId !== undefined && (s.parElement[zoneId] ?? AUCUNE).some((x) => x.toute))
