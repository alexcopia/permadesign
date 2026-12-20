import { describe, expect, it } from 'vitest'

import { codeTerrainValide, normaliserCodeTerrain } from './codeTerrain'

describe('code du terrain', () => {
  it('normalise la saisie', () => {
    expect(normaliserCodeTerrain(' tl-od ')).toBe('TLOD')
  })
  it('valide trigrammes, quadrigrammes et doublons numérotés', () => {
    expect(['TST', 'TLOD', 'TST2', 'TST12'].every(codeTerrainValide)).toBe(true)
    expect(['TS', 'TLODE', '2TST', 'TS2T', ''].some(codeTerrainValide)).toBe(false)
  })
})
