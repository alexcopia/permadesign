import { describe, expect, it } from 'vitest'

import { echantillonnerLigne } from './courbe'

describe('ligne en mode courbe (spec 3.1)', () => {
  const CONTROLE: [number, number][] = [
    [0, 0],
    [5, 5],
    [10, 0],
  ]

  it('mode angulaire : identité', () => {
    expect(echantillonnerLigne(CONTROLE, 'angulaire')).toEqual(CONTROLE)
  })

  it('mode courbe : polyligne dense passant par les points de contrôle', () => {
    const courbe = echantillonnerLigne(CONTROLE, 'courbe')
    expect(courbe.length).toBeGreaterThan(CONTROLE.length)
    expect(courbe[0]).toEqual([0, 0])
    expect(courbe[courbe.length - 1]).toEqual([10, 0])
    expect(courbe.some(([x, y]) => Math.hypot(x - 5, y - 5) < 1e-6)).toBe(true)
  })

  it('moins de 3 points : pas de courbe possible', () => {
    const deux: [number, number][] = [
      [0, 0],
      [4, 4],
    ]
    expect(echantillonnerLigne(deux, 'courbe')).toEqual(deux)
  })
})
