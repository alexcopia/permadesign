import { describe, expect, it } from 'vitest'

import type { TypeCatalogue } from '../api/client'
import { conduitDeLEau, phaseCourant, tailleTriangle, traceVersAval, trianglesCourant } from './courant'

const ligne = [
  { x: 0, y: 0 },
  { x: 60, y: 0 },
  { x: 100, y: 0 },
]
const PARTOUT = { minX: -Infinity, maxX: Infinity, minY: -Infinity, maxY: Infinity }
const taille = { pas: 20, demiLargeur: 2, longueur: 6 }

describe('conduitDeLEau', () => {
  it('suit la catégorie « Eau » du catalogue', () => {
    const type = (categories_menu: string[]) => ({ categories_menu }) as TypeCatalogue
    expect(conduitDeLEau(type(['topologie', 'eau']))).toBe(true)
    expect(conduitDeLEau(type(['circulation']))).toBe(false)
    expect(conduitDeLEau(undefined)).toBe(false)
  })
})

describe('traceVersAval', () => {
  it('va vers le bout le plus bas, quel que soit le sens du dessin', () => {
    expect(traceVersAval(ligne, 'ruisseau', (p) => 10 - p.x / 50)).toEqual(ligne)
    expect(traceVersAval(ligne, 'ruisseau', (p) => 10 + p.x / 50)).toEqual([...ligne].reverse())
  })

  it('ne se laisse pas tromper par un creux ponctuel au bout amont', () => {
    expect(traceVersAval(ligne, 'canal', (p) => (p.x === 0 ? 8 : 10 - p.x / 100))).toEqual(ligne)
  })

  it('à plat ou sans relief, garde le sens du dessin', () => {
    expect(traceVersAval(ligne, 'canal', () => 10)).toEqual(ligne)
    expect(traceVersAval(ligne, 'ruisseau', null)).toEqual(ligne)
  })

  it('une baissière de niveau retient l’eau ; en pente, elle la conduit', () => {
    expect(traceVersAval(ligne, 'baissiere', () => 10)).toBeNull()
    expect(traceVersAval(ligne, 'baissiere', null)).toBeNull()
    expect(traceVersAval(ligne, 'baissiere', (p) => 10 + p.x / 200)).toEqual([...ligne].reverse())
  })

  it('une baissière coule vers son trop-plein, même de niveau', () => {
    expect(traceVersAval(ligne, 'baissiere', () => 10, 'B')).toEqual(ligne)
    expect(traceVersAval(ligne, 'baissiere', null, 'A')).toEqual([...ligne].reverse())
  })
})

describe('phaseCourant', () => {
  it('avance en boucle, ou reste figée sans animations', () => {
    expect(phaseCourant(500, true)).toBeCloseTo(0.25)
    expect(phaseCourant(2500, true)).toBeCloseTo(0.25)
    expect(phaseCourant(500, false)).toBe(phaseCourant(1700, false))
  })
})

describe('trianglesCourant', () => {
  const abscisses = (phase: number) =>
    trianglesCourant(ligne, { ...taille, phase }, PARTOUT).map(([p, b]) => (p.x + b.x) / 2)

  it('espace les triangles d’un pas, sommets du tracé compris, pointe vers l’aval', () => {
    const triangles = trianglesCourant(ligne, { ...taille, phase: 0.5 }, PARTOUT)
    expect(triangles.map(([p, b]) => (p.x + b.x) / 2)).toEqual([10, 30, 50, 70, 90])
    for (const [pointe, g, d] of triangles) {
      expect(pointe.x).toBeGreaterThan(g.x)
      expect(g.y).toBeCloseTo(-d.y)
    }
  })

  it('avance avec la phase et boucle sans saut', () => {
    expect(abscisses(0.75)).toEqual([15, 35, 55, 75, 95])
    // Fin de cycle : chacun a rejoint la place du suivant.
    abscisses(0.999).slice(0, -1).forEach((x, i) => expect(x).toBeCloseTo(abscisses(0)[i + 1], 0))
  })

  it('naît et s’efface aux extrémités', () => {
    const [premier, second] = trianglesCourant(ligne, { ...taille, phase: 0.1 }, PARTOUT)
    expect(premier[0].x - premier[1].x).toBeCloseTo(6 * 0.2)
    expect(second[0].x - second[1].x).toBeCloseTo(6)
  })

  it('se limite à la fenêtre visible, au maximum demandé, et ignore un tracé minuscule', () => {
    expect(trianglesCourant(ligne, { ...taille, phase: 0.5 }, { ...PARTOUT, minX: 25, maxX: 55 })).toHaveLength(2)
    expect(trianglesCourant(ligne, { ...taille, phase: 0.5 }, PARTOUT, 3)).toHaveLength(3)
    expect(trianglesCourant(ligne, { ...taille, pas: 200, phase: 0.2 }, PARTOUT)).toEqual([])
  })
})

describe('tailleTriangle', () => {
  it('suit la largeur de l’ouvrage, entre deux bornes', () => {
    expect(tailleTriangle(null).demiLargeur).toBe(3.5)
    expect(tailleTriangle(12).demiLargeur).toBe(6)
    expect(tailleTriangle(200).demiLargeur).toBe(8)
  })
})
