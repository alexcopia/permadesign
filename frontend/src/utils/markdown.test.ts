// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { rendreMarkdown } from './markdown'

describe('rendreMarkdown', () => {
  it('rend le markdown courant', () => {
    const html = rendreMarkdown('### Guilde\n\n- **MM106**\n- [fiche](https://exemple.fr)')
    expect(html).toContain('<h3>Guilde</h3>')
    expect(html).toContain('<strong>MM106</strong>')
    expect(html).toContain('href="https://exemple.fr"')
  })

  it.each([
    '<img src=x onerror="alert(1)">',
    '<script>alert(1)</script>',
    '<svg onload="alert(1)"></svg>',
    '<iframe src="javascript:alert(1)"></iframe>',
    '[clic](javascript:alert(1))',
    '<a href="javascript:alert(1)">clic</a>',
    '<details open ontoggle="alert(1)">x</details>',
  ])('neutralise %s', (texte) => {
    expect(rendreMarkdown(texte)).not.toMatch(/<script|<svg|<iframe|javascript:|\son\w+=/i)
  })

  it('retire styles et formulaires', () => {
    const html = rendreMarkdown('<div style="position:fixed">a</div><form action="//x"><button>ok</button></form>')
    expect(html).not.toMatch(/style=|<form|<button/)
  })
})
