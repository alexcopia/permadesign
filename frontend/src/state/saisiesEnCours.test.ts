// @vitest-environment jsdom
import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ElementScenario } from '../api/client'
import { attendreRelecture, retenirSaisie, type SaisieEnCours, useSaisieEnCours } from './saisiesEnCours'

const element = (id: number, parent_id: number | null = null) =>
  ({ id, parent_id, nom: 'Mare', attributs: { profondeur_m: 1, etancheite: 'argile' } }) as unknown as ElementScenario

// Ce que montre une fiche ouverte maintenant (comme après un nouveau clic sur l'élément).
function fiche(e: ElementScenario): SaisieEnCours {
  let vu!: SaisieEnCours
  const Fiche = () => {
    vu = useSaisieEnCours(e)
    return null
  }
  const racine = createRoot(document.createElement('div'))
  act(() => racine.render(createElement(Fiche)))
  act(() => racine.unmount())
  return vu
}

describe('saisies en cours', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('montre la valeur saisie, même en rouvrant la fiche, puis celle du serveur', () => {
    const e = element(1)
    const oublier = retenirSaisie(e, 1, { attributs: { ...e.attributs, profondeur_m: 2 } })
    expect(fiche(e).element.attributs).toEqual({ profondeur_m: 2, etancheite: 'argile' })
    expect(fiche(element(2)).element.attributs?.profondeur_m).toBe(1)
    oublier()
    expect(fiche(e).element).toBe(e)
  })

  it('ne grise que le champ modifié, et seulement si le calcul dure', () => {
    const e = element(1)
    const oublier = retenirSaisie(e, 1, { attributs: { ...e.attributs, profondeur_m: 2 } })
    expect(fiche(e).enCalcul('attributs.profondeur_m')).toBe(false)
    vi.advanceTimersByTime(400)
    expect(fiche(e).enCalcul('attributs.profondeur_m')).toBe(true)
    expect(fiche(e).enCalcul('attributs.etancheite')).toBe(false)
    oublier()
    expect(fiche(e).enCalcul('attributs.profondeur_m')).toBe(false)
  })

  it('garde la seconde saisie quand la première aboutit', () => {
    const e = element(1)
    const premiere = retenirSaisie(e, 1, { attributs: { ...e.attributs, profondeur_m: 2 } })
    const seconde = retenirSaisie(e, 1, { attributs: { etancheite: 'bâche', profondeur_m: 2 } })
    vi.advanceTimersByTime(400)
    premiere()
    expect(fiche(e).element.attributs).toEqual({ profondeur_m: 2, etancheite: 'bâche' })
    expect(fiche(e).enCalcul('attributs.profondeur_m')).toBe(false)
    expect(fiche(e).enCalcul('attributs.etancheite')).toBe(true)
    seconde()
  })

  it('bloque aussitôt la zone retracée et ses baissières', () => {
    const oublier = retenirSaisie(element(1), 1, {}, true)
    expect([fiche(element(1)).toute, fiche(element(5, 1)).toute, fiche(element(6)).toute]).toEqual([true, true, false])
    oublier()
    expect(fiche(element(1)).toute).toBe(false)
  })
})

describe('attente de la relecture', () => {
  it('suit la lecture en cours, puis celle qui la remplace, sans en lancer', async () => {
    const client = new QueryClient()
    const fins: (() => void)[] = []
    const lire = vi.fn(() => new Promise((r) => fins.push(() => r({ lecture: fins.length }))))
    const arreter = new QueryObserver(client, { queryKey: ['scenarios', 1], queryFn: lire }).subscribe(() => {})
    fins[0]()
    await vi.waitFor(() => expect(client.isFetching()).toBe(0))

    void client.invalidateQueries({ queryKey: ['scenarios', 1] })
    let fini = false
    const attente = attendreRelecture(client, 1).then(() => (fini = true))
    void client.invalidateQueries({ queryKey: ['scenarios', 1] }) // autre modification
    fins[1]()
    await new Promise((r) => setTimeout(r, 20))
    expect(fini).toBe(false)
    fins[2]()
    await attente
    expect(lire).toHaveBeenCalledTimes(3)
    await attendreRelecture(client, 1) // rien en cours : immédiat
    expect(lire).toHaveBeenCalledTimes(3)
    arreter()
    client.clear()
  })
})
