import { describe, expect, it } from 'vitest'

import type { ElementScenario, FluxScenario } from '../api/client'
import {
  bilanEchanges,
  type Connecteur,
  epaisseursFlux,
  etiquetteFlux,
  fluxAnnuel,
  fluxPropose,
  rangsFlux,
  rapprochements,
  traceEchange,
} from './echanges'

const carre = (x: number, y: number, c = 2) => ({
  type: 'polygone' as const,
  rayon_angles: 0,
  points: [[x, y], [x + c, y], [x + c, y + c], [x, y + c]] as [number, number][],
})
const lieu = (id: number, x: number, connecteurs: Connecteur[]) =>
  ({ id, type_catalogue: 'terrain_integre', geometrie: carre(x, 0), attributs: { connecteurs } }) as unknown as ElementScenario
const flux = (id: number, source_id: number, destination_id: number, plus: Partial<FluxScenario> = {}) =>
  ({ id, source_id, destination_id, type_flux_id: 'fumier', quantite_valeur: null, quantite_unite: 't', ...plus }) as FluxScenario

const surplus = (quantite: number | null, plus: Partial<Connecteur> = {}): Connecteur => ({
  ressource: 'fumier', sens: 'surplus', quantite, unite: 't', periode: 'an', ...plus,
})
const besoin = (quantite: number | null, plus: Partial<Connecteur> = {}) => surplus(quantite, { sens: 'besoin', ...plus })

describe('échanges du territoire', () => {
  it('ramène les quantités à l’année', () => {
    expect(fluxAnnuel(flux(1, 1, 2, { quantite_valeur: 2, frequence_valeur: 3, frequence_periode: 'mois' }))).toBe(72)
    expect(fluxAnnuel(flux(1, 1, 2, { quantite_valeur: 40 }))).toBe(40)
    expect(fluxAnnuel(flux(1, 1, 2))).toBeNull()
  })

  it('dresse le bilan par ressource et par unité, flux déduits', () => {
    const elements = [lieu(1, 0, [surplus(5, { periode: 'mois' })]), lieu(2, 10, [besoin(40)]), lieu(3, 20, [besoin(10, { unite: 'm³' })])]
    const [m3, t] = bilanEchanges(elements, [flux(9, 1, 2, { quantite_valeur: 30 })]).sort((a, b) =>
      (a.unite ?? '').localeCompare(b.unite ?? ''),
    )
    expect(t).toMatchObject({ unite: 't', totalSurplus: 60, totalBesoins: 40, echange: 30, manque: 10, fluxNonComptes: 0 })
    expect(m3).toMatchObject({ unite: 'm³', totalSurplus: 0, totalBesoins: 10, manque: 10 })
  })

  it('un surplus livré ailleurs ne couvre pas un besoin', () => {
    const elements = [lieu(1, 0, [surplus(100)]), lieu(2, 10, [besoin(40)]), lieu(3, 20, [])]
    expect(bilanEchanges(elements, [flux(9, 1, 3, { quantite_valeur: 100 })])[0].manque).toBe(40)
  })

  it('ignore le flux d’un lieu retiré', () => {
    const elements = [lieu(2, 10, [besoin(40)])]
    expect(bilanEchanges(elements, [flux(9, 1, 2, { quantite_valeur: 40 })])[0]).toMatchObject({ echange: 0, manque: 40 })
  })

  it('signale les flux qu’il ne peut pas compter', () => {
    const elements = [lieu(1, 0, [surplus(5)]), lieu(2, 10, [besoin(5)])]
    expect(bilanEchanges(elements, [flux(9, 1, 2)])[0]).toMatchObject({ fluxNonComptes: 1, manque: 5 })
  })

  it('rapproche les surplus des besoins, au plus près d’abord, sans doublon', () => {
    const elements = [lieu(1, 0, [surplus(50)]), lieu(2, 100, [besoin(20)]), lieu(3, 10, [besoin(80)])]
    const propositions = (f: FluxScenario[]) => rapprochements(bilanEchanges(elements, f), elements, f)
    expect(propositions([]).map((r) => [r.destinationId, r.quantite])).toEqual([[3, 50], [2, 20]])
    expect(propositions([flux(9, 1, 3, { quantite_valeur: 40 })]).map((r) => [r.destinationId, r.quantite])).toEqual([[2, 10]])
    expect(fluxPropose(propositions([])[0], undefined)).toMatchObject({ type_flux_libre: 'fumier', quantite_valeur: 50, quantite_unite: 't' })
  })

  it('pondère les flèches à unité égale', () => {
    const e = epaisseursFlux([
      flux(1, 1, 2, { quantite_valeur: 100 }),
      flux(2, 1, 2, { quantite_valeur: 25 }),
      flux(3, 1, 2, { quantite_valeur: 9000, quantite_unite: 'm³' }),
      flux(4, 1, 2),
    ])
    expect(e.get(1)).toBe(e.get(3))
    expect(e.get(2)!).toBeLessThan(e.get(1)!)
    expect(e.has(4)).toBe(false)
  })

  it('trace un arc de bord à bord, l’aller et le retour de part et d’autre', () => {
    const [a, b] = [{ geometrie: carre(0, 0) }, { geometrie: carre(20, 0) }]
    const aller = traceEchange(a, b)
    expect(aller[0].x).toBeGreaterThan(2)
    expect(aller.at(-1)!.x).toBeLessThan(20)
    const milieu = (t: { y: number }[]) => t[Math.floor(t.length / 2)].y - 1
    expect(milieu(aller) * milieu(traceEchange(b, a))).toBeLessThan(0)
    expect(Math.abs(milieu(traceEchange(a, b, 1)))).toBeGreaterThan(Math.abs(milieu(aller)))
    // Lieux emboîtés : le tracé subsiste.
    expect(traceEchange({ geometrie: carre(0, 0, 20) }, { geometrie: carre(5, 5) }).length).toBeGreaterThan(2)
  })

  it('range les flux de même trajet et les étiquette', () => {
    expect([...rangsFlux([flux(1, 1, 2), flux(2, 1, 2), flux(3, 2, 1)]).values()]).toEqual([0, 1, 0])
    expect(etiquetteFlux(flux(1, 1, 2, { quantite_valeur: 40 }), undefined)).toBe('fumier · 40 t/an')
    expect(etiquetteFlux(flux(1, 1, 2), undefined)).toBe('fumier')
  })
})
