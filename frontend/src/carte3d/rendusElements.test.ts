import { describe, expect, it } from 'vitest'

import type { ElementScenario, TypeCatalogue } from '../api/client'
import type { RepereScene } from './relief'
import { construireRendus, type RenduCourant, type RenduLigne, type RenduSurface } from './rendusElements'

const RS: RepereScene = { repere: { taille_cellule_m: 0.4, rotation_deg: 0 }, altitudeReference: 0, exageration: 1 }

const element = (id: number, type: string, geometrie: unknown, extra: Partial<ElementScenario> = {}) =>
  ({ id, type_catalogue: type, geometrie, attributs: {}, visible: true, derniere_capture: null, ...extra }) as unknown as ElementScenario

const types = new Map<string, TypeCatalogue>(
  [
    { slug: 'fosse', categories_menu: ['topologie', 'eau'], icone: { couleur: '#8a6a4c', couleur_contour: '#5f4832', forme: 'trait' } },
    { slug: 'mare', categories_menu: ['eau'], icone: { couleur: '#6e94a8', couleur_contour: '#4a6b7d', forme: 'goutte' } },
    { slug: 'zone_sol', est_zone: 'sol', categories_menu: ['zone'], icone: { couleur: '#a5795a' } },
    { slug: 'zone_permacole', est_zone: 'permacole', categories_menu: ['zone'], icone: { couleur: '#5d8a54' } },
  ].map((t) => [t.slug, t as unknown as TypeCatalogue]),
)

const ligne = { type: 'ligne', points: [[0, 0], [10, 0]], mode: 'angulaire' }

describe('construireRendus', () => {
  it('ligne à largeur réelle : ruban + axe ; sans largeur : trait seul', () => {
    const { rendus } = construireRendus(
      [element(1, 'fosse', ligne, { attributs: { largeur_m: 0.8 } }), element(2, 'fosse', ligne)],
      types,
      null,
      RS,
      false,
    )
    expect(rendus.filter((r) => r.id === 1).map((r) => r.genre)).toEqual(['surface', 'ligne', 'courant'])
    expect(rendus.filter((r) => r.id === 2).map((r) => r.genre)).toEqual(['ligne', 'courant'])
    expect((rendus.find((r) => r.id === 2) as RenduLigne).largeurPx).toBeGreaterThan(1)
  })

  it('ligne d’eau : courant en mètres, à la largeur de l’ouvrage', () => {
    const { rendus } = construireRendus([element(1, 'fosse', ligne, { attributs: { largeur_m: 0.8 } })], types, null, RS, false)
    const courant = rendus.find((r) => r.genre === 'courant') as RenduCourant
    expect(courant.demiLargeurM).toBeCloseTo(0.4)
    expect(courant.trace.map((p) => p.x)).toEqual([0, 4])
  })

  it('zone de sol : teinte et libellé de sa texture', () => {
    const carre = { type: 'polygone', points: [[0, 0], [5, 0], [5, 5], [0, 5]] }
    const zone = element(1, 'zone_sol', carre, { attributs: { texture: 'argileuse' } })
    const { rendus, libelles } = construireRendus([zone], types, null, RS, false)
    expect(rendus[0]).toMatchObject({ couleur: 0x7d4038, pointille: true })
    expect(libelles.map((l) => l.texte)).toEqual(['argileuse'])
  })

  it('surfaces : zone permacole libellée, éléments masqués ignorés, points en pastille', () => {
    const carre = { type: 'polygone', points: [[0, 0], [5, 0], [5, 5], [0, 5]] }
    const { rendus, libelles } = construireRendus(
      [
        element(1, 'zone_permacole', carre, { attributs: { numero_zone: 2 } }),
        element(2, 'mare', { type: 'cercle', centre_x: 2, centre_y: 2, rayon: 1 }, { visible: false }),
        element(3, 'mare', { type: 'point', x: 1, y: 1 }),
      ],
      types,
      null,
      RS,
      false,
    )
    expect(rendus.map((r) => [r.id, r.genre])).toEqual([
      [1, 'surface'],
      [3, 'point'],
    ])
    expect((rendus[0] as RenduSurface).ordre).toBe(0)
    expect(libelles.map((l) => l.texte)).toEqual(['Z2'])
  })

  it('vue terrain sans capture : esquisse en pointillé', () => {
    const { rendus } = construireRendus([element(1, 'fosse', ligne)], types, null, RS, true)
    expect((rendus[0] as RenduLigne).pointille).toBe(true)
  })
})
