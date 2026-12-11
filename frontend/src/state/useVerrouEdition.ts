import { useCallback, useEffect, useRef, useState } from 'react'

import { useQueryClient } from '@tanstack/react-query'

import { api, type ScenarioDetail } from '../api/client'
import { useEtatVerrou } from '../api/hooks'
import { useHistoriqueStore } from './historique'

/**
 * Verrou d'édition côté client : un seul éditeur actif à la fois.
 * - `enDesign` : l'utilisateur a les droits ET détient le verrou.
 * - `prendreLaMain` : acquiert le verrou (le propriétaire peut préempter).
 * - Battement (heartbeat) pendant l'édition ; si préempté, message + bascule
 *   automatique en lecture. Le verrou est relâché en quittant le scénario.
 */
export function useVerrouEdition(scenario: ScenarioDetail | undefined) {
  const queryClient = useQueryClient()
  const id = scenario?.id ?? 0
  const role = scenario?.mon_role ?? 'viewer'
  const peutDemander = role !== 'viewer'
  const estProprietaire = role === 'owner'

  const { data: verrou } = useEtatVerrou(id, scenario !== undefined)
  const jeSuisEditeur = verrou?.je_suis_editeur ?? scenario?.je_suis_editeur ?? false
  const editeurActif = verrou?.editeur_actif ?? scenario?.editeur_actif ?? null
  const enDesign = peutDemander && jeSuisEditeur

  const [message, setMessage] = useState<string | null>(null)

  const rafraichir = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['verrou', id] })
    queryClient.invalidateQueries({ queryKey: ['scenarios', id] })
  }, [queryClient, id])

  const prendreLaMain = useCallback(async () => {
    const r = await api.acquerirVerrou(id)
    if (!r.accorde) {
      setMessage(`Édition en cours par ${r.editeur_actif?.nom ?? 'un autre utilisateur'}.`)
    }
    rafraichir()
  }, [id, rafraichir])

  const passerEnLecture = useCallback(async () => {
    await api.libererVerrou(id)
    rafraichir()
  }, [id, rafraichir])

  // Battement régulier tant que je détiens le verrou ; détecte la préemption.
  const editeurRef = useRef(jeSuisEditeur)
  editeurRef.current = jeSuisEditeur
  useEffect(() => {
    if (!jeSuisEditeur) return
    const timer = setInterval(async () => {
      try {
        const r = await api.battementVerrou(id)
        if (!r.detenu) {
          setMessage(
            `${r.editeur_actif?.nom ?? 'Le propriétaire'} a repris la main — passage en lecture seule.`,
          )
          rafraichir()
        }
      } catch {
        /* réseau : on réessaiera au prochain battement */
      }
    }, 10000)
    return () => clearInterval(timer)
  }, [jeSuisEditeur, id, rafraichir])

  // Mise à jour externe (ex. synchronisation PermaGuild) : appliquée côté
  // serveur même pendant l'édition. On recharge le scénario et on vide
  // l'historique d'annulation (un Ctrl+Z ne doit pas défaire la mise à jour).
  const majExterneVue = useRef<string | null | undefined>(undefined)
  const majExterne = verrou?.maj_externe_le
  useEffect(() => {
    if (verrou === undefined) return
    const precedente = majExterneVue.current
    majExterneVue.current = majExterne ?? null
    if (precedente === undefined || !majExterne || precedente === majExterne) return
    queryClient.invalidateQueries({ queryKey: ['scenarios', id] })
    useHistoriqueStore.getState().reinitialiser()
    setMessage(
      `Mise à jour externe appliquée — ${verrou.maj_externe_resume ?? 'source externe'}.` +
        ' Historique d’annulation réinitialisé.',
    )
  }, [verrou, majExterne, queryClient, id])

  // Relâche le verrou en quittant le scénario (le TTL couvre la fermeture d'onglet).
  useEffect(
    () => () => {
      if (editeurRef.current) void api.libererVerrou(id)
    },
    [id],
  )

  return {
    role,
    enDesign,
    jeSuisEditeur,
    editeurActif,
    estProprietaire,
    peutDemander,
    prendreLaMain,
    passerEnLecture,
    message,
    effacerMessage: () => setMessage(null),
  }
}

export type EditionScenario = ReturnType<typeof useVerrouEdition>
