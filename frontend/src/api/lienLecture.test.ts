import { describe, expect, it } from 'vitest'

import { jetonDuLien, recueillirLien } from './lienLecture'

function stockage(): Pick<Storage, 'getItem' | 'setItem'> {
  const valeurs = new Map<string, string>()
  return { getItem: (cle) => valeurs.get(cle) ?? null, setItem: (cle, valeur) => void valeurs.set(cle, valeur) }
}

const PAGE = '/scenarios/1/versions/2'

describe('lien de lecture', () => {
  it('garde le jeton pour cette page et le retire de l’adresse', () => {
    const s = stockage()
    const adresses: string[] = []
    recueillirLien({ pathname: PAGE, search: '?a=1', hash: '#acces=pdl_x' }, s, (url) => adresses.push(url))
    expect(adresses).toEqual([`${PAGE}?a=1`])
    expect(jetonDuLien(PAGE, s)).toBe('pdl_x')
    expect(jetonDuLien('/scenarios/1/versions/3', s)).toBeNull()
  })

  it('ne touche à rien sans jeton', () => {
    const s = stockage()
    recueillirLien({ pathname: PAGE, search: '', hash: '#autre' }, s, () => expect.unreachable())
    expect(jetonDuLien(PAGE, s)).toBeNull()
  })
})
