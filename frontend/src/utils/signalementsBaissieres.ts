// Pentes inversées remontées dans les signalements (spec 12.6), regroupées par zone
// de baissières : un par problème noierait les autres. Déduits du relief à
// l'affichage, ils disparaissent dès que le tracé est corrigé. Pur.

import type { ElementScenario } from '../api/client'
import { type Baissiere, nomAffiche } from './baissieres'

export interface SignalementBaissieres {
  zoneId: number | null // null : baissières dessinées hors zone
  message: string
  nbProblemes: number
  baissieres: { id: number; nom: string }[] // de la plus à la moins touchée
}

const pluriel = (n: number, mot: string) => `${n} ${mot.replaceAll('*', n > 1 ? 's' : '')}`

export function signalementsBaissieres(
  elements: ElementScenario[],
  descriptions: Map<number, Baissiere>,
): SignalementBaissieres[] {
  const parId = new Map(elements.map((e) => [e.id, e]))
  const groupes = new Map<number | null, ElementScenario[]>()
  for (const e of elements) {
    if (!descriptions.get(e.id)?.pentesInversees.length) continue
    const zone = e.parent_id != null && parId.get(e.parent_id)?.type_catalogue === 'zone_baissieres' ? e.parent_id : null
    groupes.set(zone, [...(groupes.get(zone) ?? []), e])
  }
  const nb = (e: ElementScenario) => descriptions.get(e.id)!.pentesInversees.length
  return [...groupes].map(([zoneId, touchees]) => {
    const nbProblemes = touchees.reduce((s, e) => s + nb(e), 0)
    const nomZone = zoneId === null ? null : parId.get(zoneId)?.nom
    const ou = zoneId === null ? 'Baissières hors zone' : nomZone ? `Zone de baissières « ${nomZone} »` : 'Zone de baissières'
    return {
      zoneId,
      nbProblemes,
      message: `${ou} : ${pluriel(nbProblemes, 'pente* inversée*')} sur ${pluriel(touchees.length, 'baissière*')}. L’eau y resterait bloquée au lieu d’aller au trop-plein.`,
      baissieres: touchees.sort((a, b) => nb(b) - nb(a)).map((e) => ({ id: e.id, nom: nomAffiche(e, 'Baissière') })),
    }
  })
}
