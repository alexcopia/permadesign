import { describe, expect, it } from 'vitest'

import type { ElementScenario } from '../api/client'
import type { Baissiere } from './baissieres'
import { signalementsBaissieres } from './signalementsBaissieres'

const element = (id: number, parent_id: number | null = null, type_catalogue = 'baissiere', nom: string | null = null) =>
  ({ id, parent_id, type_catalogue, nom, attributs: { numero: id } }) as unknown as ElementScenario
const avec = (...nb: [number, number][]) =>
  new Map(nb.map(([id, n]) => [id, { id, pentesInversees: Array(n).fill({}) } as unknown as Baissiere]))

describe('signalements des baissières', () => {
  it('un seul par zone, qui compte les problèmes et cite les plus touchées d’abord', () => {
    const elements = [element(100, null, 'zone_baissieres', 'Du haut'), element(1, 100), element(2, 100), element(3, 100)]
    const [s, ...autres] = signalementsBaissieres(elements, avec([1, 1], [2, 3], [3, 0]))
    expect(autres).toEqual([])
    expect(s).toMatchObject({ zoneId: 100, nbProblemes: 4, baissieres: [{ id: 2, nom: 'BS2' }, { id: 1, nom: 'BS1' }] })
    expect(s.message).toContain('Zone de baissières « Du haut » : 4 pentes inversées sur 2 baissières.')
  })

  it('les baissières hors zone ensemble, à part', () => {
    const elements = [element(100, null, 'zone_baissieres'), element(1, 100), element(2), element(3, 50)]
    const r = signalementsBaissieres([...elements, element(50, null, 'guilde')], avec([1, 1], [2, 1], [3, 1]))
    expect(r.map((s) => [s.zoneId, s.nbProblemes])).toEqual([[100, 1], [null, 2]])
    expect(r[0].message).toContain('Zone de baissières : 1 pente inversée sur 1 baissière.')
  })

  it('rien à signaler sans pente inversée', () => {
    expect(signalementsBaissieres([element(1)], avec([1, 0]))).toEqual([])
  })
})
