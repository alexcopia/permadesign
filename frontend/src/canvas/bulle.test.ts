import { describe, expect, it } from 'vitest'

import { ancrageBulle, tenteDeplacement, texteSuppression } from './bulle'

describe('tenteDeplacement', () => {
  it('un clic, même un peu tremblé, reste une sélection', () => {
    expect(tenteDeplacement({ x: 100, y: 100 }, { x: 100, y: 100 })).toBe(false)
    expect(tenteDeplacement({ x: 100, y: 100 }, { x: 102, y: 98 })).toBe(false)
  })

  it('un glisser franc est une tentative de déplacement, dans tous les sens', () => {
    expect(tenteDeplacement({ x: 100, y: 100 }, { x: 110, y: 100 })).toBe(true)
    expect(tenteDeplacement({ x: 100, y: 100 }, { x: 96, y: 96 })).toBe(true)
  })
})

describe('texteSuppression', () => {
  it('accorde selon le nombre d’éléments', () => {
    expect(texteSuppression(1)).toBe('Élément supprimé, Ctrl+Z pour annuler')
    expect(texteSuppression(3)).toBe('3 éléments supprimés, Ctrl+Z pour annuler')
  })
})

describe('ancrageBulle', () => {
  it('au point visé quand la place suffit', () => {
    expect(ancrageBulle({ x: 400, y: 300 }, 1000, 600)).toEqual({ x: 400, y: 300 })
  })

  it('ramenée dans le canvas près des bords', () => {
    expect(ancrageBulle({ x: 5, y: 5 }, 1000, 600)).toEqual({ x: 140, y: 48 })
    expect(ancrageBulle({ x: 995, y: 600 }, 1000, 600)).toEqual({ x: 860, y: 600 })
  })

  it('au centre sans point visé, ou s’il est hors de l’écran', () => {
    expect(ancrageBulle(null, 1000, 600)).toEqual({ x: 500, y: 300 })
    expect(ancrageBulle({ x: -50, y: 300 }, 1000, 600)).toEqual({ x: 500, y: 300 })
    expect(ancrageBulle({ x: 400, y: 900 }, 1000, 600)).toEqual({ x: 500, y: 300 })
  })

  it('centrée dans un canvas plus étroit que la bulle', () => {
    expect(ancrageBulle({ x: 10, y: 200 }, 200, 600).x).toBe(100)
  })
})
