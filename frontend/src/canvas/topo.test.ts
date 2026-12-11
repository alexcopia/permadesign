import { describe, expect, it } from 'vitest'

import { epaisseurPente, flechesZonePentue, lireNombre, vecteursPente } from './topo'

const CARRE: [number, number][] = [
  [-2, -2],
  [2, -2],
  [2, 2],
  [-2, 2],
]

describe('topo', () => {
  it('lireNombre : valeur finie, sinon défaut', () => {
    expect(lireNombre({ a: 3 }, 'a', 0)).toBe(3)
    expect(lireNombre({ a: 'x' }, 'a', 7)).toBe(7)
    expect(lireNombre(null, 'a', 7)).toBe(7)
  })

  it('épaisseur bornée et croissante avec la pente', () => {
    expect(epaisseurPente(0)).toBe(1.5)
    expect(epaisseurPente(10)).toBeGreaterThan(epaisseurPente(5))
    expect(epaisseurPente(1000)).toBe(12)
  })

  it('cuvette : flèches vers le centre ; colline : vers l’extérieur', () => {
    const dist = (p: { x: number; y: number }) => Math.hypot(p.x, p.y)
    for (const [a, b] of flechesZonePentue(CARRE, 'cuvette', 0)) expect(dist(b)).toBeLessThan(dist(a))
    for (const [a, b] of flechesZonePentue(CARRE, 'colline', 0)) expect(dist(b)).toBeGreaterThan(dist(a))
  })

  it('directionnelle : faisceau de 3 flèches dans la direction donnée', () => {
    const fleches = flechesZonePentue(CARRE, 'directionnelle', 90)
    expect(fleches).toHaveLength(3)
    for (const [a, b] of fleches) {
      expect(b.y).toBeGreaterThan(a.y) // 90° = +y monde
      expect(b.x).toBeCloseTo(a.x, 9)
    }
  })

  it('vecteurs de pente : descendent vers la courbe plus basse', () => {
    const contours = [
      { points: [[0, 0], [10, 0]] as [number, number][], altitude: 120 },
      { points: [[0, 5], [10, 5]] as [number, number][], altitude: 118 },
    ]
    const vecteurs = vecteursPente(contours, 0.4)
    const depuisHaut = vecteurs.filter((v) => v.a.y === 0)
    expect(depuisHaut.length).toBeGreaterThan(0)
    for (const v of depuisHaut) expect(v.b.y).toBeGreaterThan(v.a.y)
    const depuisBas = vecteurs.filter((v) => v.a.y === 5)
    for (const v of depuisBas) expect(v.b.y).toBeGreaterThan(v.a.y) // s'éloigne de la courbe haute
  })
})
