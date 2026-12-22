// Tracé automatique des baissières d'une zone par le serveur, et son historique.

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { api, ErreurApi, type ElementScenario, type GenerationBaissieres, type ScenarioDetail } from '../api/client'
import { pointReference } from '../canvas/geometrieUtils'
import { genererBaissieres } from './avancementCalcul'
import { useHistoriqueStore } from './historique'
import { attendreRelecture, retenirSaisie } from './saisiesEnCours'
import { restaurerElements, supprimerElements } from './suppressionElements'
import { useUIStore } from './uiStore'

const bulle = (zone: ElementScenario, texte: string) =>
  useUIStore.getState().afficherBulle(texte, pointReference(zone.geometrie))

// Demande le tracé. Baissières retouchées à la main : le serveur refuse (409), on
// demande confirmation. Null si l'utilisateur renonce.
export async function demanderBaissieres(zoneId: number): Promise<GenerationBaissieres | null> {
  try {
    return await genererBaissieres(zoneId, false)
  } catch (e) {
    if (!(e instanceof ErreurApi && e.statut === 409)) throw e
    if (!window.confirm(`${e.message}.\nRetracer quand même ? (Ctrl+Z pour revenir en arrière)`)) return null
    return genererBaissieres(zoneId, true)
  }
}

// Ce que le tracé a de particulier, à dire sur la zone.
export function signalerTrace(zone: ElementScenario, resultat: GenerationBaissieres) {
  if (resultat.creees.length === 0) {
    bulle(zone, 'Aucune baissière ne tient dans cette zone')
  } else if (!resultat.suit_le_relief) {
    const espacement = Number(resultat.attributs.espacement_m).toLocaleString('fr-FR')
    bulle(zone, `Relief plat ou non importé : baissières parallèles, tous les ${espacement} m`)
  }
}

export const signalerEchec = (zone: ElementScenario, erreur: unknown) =>
  bulle(zone, erreur instanceof ErreurApi ? erreur.message : 'Échec du tracé, réessayez')

// (Re)trace les baissières de la zone, avec d'autres réglages s'il y en a. Une
// seule action à annuler : réglages et baissières d'avant reviennent ensemble.
export async function retracerBaissieres(zone: ElementScenario, reglages?: Record<string, unknown>) {
  const avant = zone.attributs ?? {}
  if (reglages) await api.modifierElement(zone.id, { attributs: reglages })
  let resultat: GenerationBaissieres | null = null
  try {
    resultat = await demanderBaissieres(zone.id)
  } finally {
    // Renoncement ou refus : les réglages doivent rester ceux du tracé en place.
    if (!resultat && reglages) await api.modifierElement(zone.id, { attributs: avant })
  }
  if (!resultat) return
  const { creees, supprimees, attributs: apres } = resultat
  // Supprimer d'abord : les baissières rendues retrouvent leur numéro.
  useHistoriqueStore.getState().enregistrer({
    label: 'Tracé des baissières',
    annuler: async () => {
      await supprimerElements(creees)
      await restaurerElements(supprimees)
      await api.modifierElement(zone.id, { attributs: avant })
    },
    refaire: async () => {
      await supprimerElements(supprimees)
      await restaurerElements(creees)
      await api.modifierElement(zone.id, { attributs: apres })
    },
  })
  signalerTrace(zone, resultat)
}

export function useRetracerBaissieres(scenario: ScenarioDetail) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ zone, reglages }: { zone: ElementScenario; reglages?: Record<string, unknown> }) =>
      retracerBaissieres(zone, reglages),
    onMutate: ({ zone, reglages }) => ({
      oublier: retenirSaisie(zone, zone.id, reglages ? { attributs: reglages } : {}, true),
    }),
    onError: (erreur, { zone }) => signalerEchec(zone, erreur),
    // Refusé ou abandonné : la relecture rend les réglages en place.
    onSettled: (_resultat, _erreur, _variables, contexte) => {
      void queryClient.invalidateQueries({ queryKey: ['scenarios', scenario.id] })
      void attendreRelecture(queryClient, scenario.id).finally(contexte?.oublier)
    },
  })
}
