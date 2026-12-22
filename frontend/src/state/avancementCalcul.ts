// Suivi des calculs longs du serveur (tracé des baissières, terrassement) : interrogé
// seulement quand une réponse tarde, pour ne rien coûter aux gestes courants.

import { useIsFetching } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { create } from 'zustand'

import { api, type Avancement, type GenerationBaissieres } from '../api/client'

const ATTENTE_MS = 500
const PERIODE_MS = 500
// Entre la fin du tracé et la relecture du scénario, rien n'est en cours un instant.
const REPIT_MS = 300

const useTraces = create<{ nb: number }>(() => ({ nb: 0 }))

export async function genererBaissieres(zoneId: number, ecraser: boolean): Promise<GenerationBaissieres> {
  useTraces.setState((s) => ({ nb: s.nb + 1 }))
  try {
    return await api.genererBaissieres(zoneId, ecraser)
  } finally {
    useTraces.setState((s) => ({ nb: s.nb - 1 }))
  }
}

// `actif` : montrer l'indicateur. `avancement` : null tant que le serveur n'a rien publié.
export function useAvancementCalcul(scenarioId: number): { actif: boolean; avancement: Avancement | null } {
  const trace = useTraces((s) => s.nb > 0)
  // Relire le scénario ou le modelé recalcule le terrassement s'il a changé.
  const relecture = useIsFetching({ queryKey: ['scenarios', scenarioId], exact: true })
  const modele = useIsFetching({ queryKey: ['scenarios', scenarioId, 'modele-terrain'] })
  const occupe = trace || relecture + modele > 0
  const [tarde, setTarde] = useState(false)
  const [avancement, setAvancement] = useState<Avancement | null>(null)

  useEffect(() => {
    const minuterie = setTimeout(() => setTarde(occupe), occupe ? ATTENTE_MS : REPIT_MS)
    return () => clearTimeout(minuterie)
  }, [occupe])

  useEffect(() => {
    if (!tarde) return
    let fini = false
    const suivre = async () => {
      while (!fini) {
        // Une nouvelle manquée est sans conséquence : la suivante arrive.
        const recu = await api.obtenirAvancement(scenarioId).catch(() => null)
        // Null : entre deux étapes, on garde la dernière.
        if (!fini && recu) setAvancement(recu)
        await new Promise((r) => setTimeout(r, PERIODE_MS))
      }
    }
    void suivre()
    return () => {
      fini = true
      setAvancement(null)
    }
  }, [tarde, scenarioId])

  return { actif: tarde && (trace || avancement !== null), avancement }
}
