import { describe, expect, it } from 'vitest'

import { editionPossible, elementVisibleAuPalier, formeReduiteEnPoint, palierPourZoom } from './lod'

describe('paliers de niveau de détail (spec 12.7)', () => {
  it('quatre paliers selon le zoom', () => {
    expect(palierPourZoom(1.5)).toBe(1)
    expect(palierPourZoom(0.5)).toBe(2)
    expect(palierPourZoom(0.2)).toBe(3)
    expect(palierPourZoom(0.08)).toBe(4)
  })

  it('édition possible tant que la grille est visible (paliers 1-3)', () => {
    expect(editionPossible(1)).toBe(true)
    expect(editionPossible(2)).toBe(true)
    expect(editionPossible(3)).toBe(true)
    expect(editionPossible(4)).toBe(false)
  })

  it('au palier 4, seules zones et guildes restent visibles', () => {
    expect(elementVisibleAuPalier(4, false, false)).toBe(false)
    expect(elementVisibleAuPalier(4, true, false)).toBe(true)
    expect(elementVisibleAuPalier(4, false, true)).toBe(true)
    expect(elementVisibleAuPalier(3, false, false)).toBe(true)
  })

  it('paliers 3-4 : éléments réduits à leur point central (pas les zones ni les lignes)', () => {
    expect(formeReduiteEnPoint(3, false)).toBe(true)
    expect(formeReduiteEnPoint(4, false)).toBe(true)
    expect(formeReduiteEnPoint(2, false)).toBe(false)
    expect(formeReduiteEnPoint(3, true)).toBe(false)
    // Les lignes/courbes gardent leur tracé tant qu'elles sont visibles.
    expect(formeReduiteEnPoint(3, false, true)).toBe(false)
    expect(formeReduiteEnPoint(4, false, true)).toBe(false)
  })
})
