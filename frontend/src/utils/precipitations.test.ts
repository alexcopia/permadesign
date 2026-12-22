import { describe, expect, it } from 'vitest'

import type { Precipitations } from '../api/client'
import { coller, graduations, moisIncoherents, referenceRetenue, versGrille, versMensuelles } from './precipitations'

const mois = (v: number) => Array<number>(12).fill(v)
const PLUIES = { moyennes: mois(60), decennales: mois(100), centennales: mois(150) }

describe('graduations', () => {
  it('rondes, et au-dessus du maximum', () => {
    expect(graduations(177)).toEqual([0, 50, 100, 150, 200])
    expect(graduations(100)).toEqual([0, 20, 40, 60, 80, 100])
    expect(graduations(0.7)).toEqual([0, 0.2, 0.4, 0.6, 0.8])
    expect(graduations(0)).toEqual([0, 10])
  })
})

describe('coller', () => {
  const grille = versGrille(PLUIES)

  it('un bloc de tableur, à partir de la case', () => {
    const g = coller(grille, 10, 1, '101,5\t160\n1 020\t1 500\n9\t9\n')!
    expect(g.decennales.slice(9)).toEqual(['100', '101.5', '1020'])
    expect(g.centennales.slice(9)).toEqual(['150', '160', '1500'])
    expect(g.moyennes).toEqual(grille.moyennes)
  })

  it('douze mois en ligne deviennent une colonne', () => {
    const g = coller(grille, 0, 0, [...Array(12).keys()].join('\t'))!
    expect(g.moyennes).toEqual([...Array(12).keys()].map(String))
    expect(g.decennales).toEqual(grille.decennales)
  })

  it('laisse une valeur seule au champ, et ignore le texte', () => {
    expect(coller(grille, 0, 0, '55')).toBeNull()
    expect(coller(grille, 0, 0, 'Janvier\nFévrier')).toEqual(grille)
  })
})

it('une case vide ou illisible n’est pas un nombre', () => {
  const g = { ...versGrille(PLUIES), moyennes: ['', 'x', '-3', '4,5', ...Array<string>(8).fill('60')] }
  expect(versMensuelles(g).moyennes.slice(0, 5)).toEqual([0, 0, 0, 4.5, 60])
  expect(versMensuelles(g, NaN).moyennes[0]).toBeNaN()
})

it('signale les mois où le rare est sous le courant', () => {
  expect(moisIncoherents(PLUIES)).toEqual([])
  expect(moisIncoherents({ ...PLUIES, decennales: [50, ...mois(100).slice(1)] })).toEqual(['janv.'])
})

it('référence : jamais celle de l’estimation après une retouche', () => {
  const estimation = { ...PLUIES, origine: 'estimation', source: 'estimation', reference: 'Estimation…' } as Precipitations
  expect(referenceRetenue(' ', estimation)).toBe('Estimation de PermaDesign, modifiée à la main.')
  expect(referenceRetenue(' Station X ', estimation)).toBe('Station X')
  expect(referenceRetenue('', { ...estimation, origine: 'manuel' })).toBe('')
})
