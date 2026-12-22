import { describe, expect, it } from 'vitest'

import { svgTexture, texture } from './textures'

describe('svgTexture', () => {
  const paves = texture('chemin-paves')!

  it('teinte le motif', () => {
    expect(svgTexture(paves, '#C0392b')).toContain('fill="#C0392b"')
  })

  it('n’insère jamais une couleur invalide', () => {
    const svg = svgTexture(paves, '"><img src=x onerror=alert(1)>')
    expect(svg).not.toContain('<img')
    expect(svg).toContain('fill="#888888"')
  })
})
