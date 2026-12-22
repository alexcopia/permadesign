import { describe, expect, it } from 'vitest'

import type { ElementScenario, ReliefTerrain, Terrain } from '../api/client'
import type { Point2D } from '../canvas/projection'
import {
  cascades,
  creerSolLisse,
  decrireBaissiere,
  nomAffiche,
  reperesBaissiere,
  textePente,
  textePenteInversee,
} from './baissieres'

const baissiere = (id: number, points: [number, number][], attributs: Record<string, unknown> = {}, autres = {}) =>
  ({
    id,
    type_catalogue: 'baissiere',
    nom: null,
    visible: true,
    parent_id: null,
    attributs: { numero: id, largeur_m: 1, trop_plein: 'B', ...attributs },
    geometrie: { type: 'ligne', points, mode: 'angulaire' },
    ...autres,
  }) as unknown as ElementScenario

const decrire = (e: ElementScenario, sol: ((p: Point2D) => number) | null) => decrireBaissiere(e, e.geometrie, sol, 1)!

describe('repères', () => {
  it('BS et KP portent le numéro, KL suit les extrémités', () => {
    expect(reperesBaissiere(baissiere(1, []))).toEqual({ bs: 'BS1', kp: 'KP1', klA: 'KL1', klB: 'KL2' })
    expect(reperesBaissiere(baissiere(3, []))).toEqual({ bs: 'BS3', kp: 'KP3', klA: 'KL5', klB: 'KL6' })
    expect(reperesBaissiere({ type_catalogue: 'noue', attributs: { numero: 1 } })).toBeNull()
  })

  it('le nom choisi passe avant le repère, puis le type', () => {
    expect(nomAffiche(baissiere(2, []), 'Baissière')).toBe('BS2')
    expect(nomAffiche(baissiere(2, [], {}, { nom: 'Du haut' }), 'Baissière')).toBe('Du haut')
    expect(nomAffiche({ nom: null, type_catalogue: 'mare', attributs: {} }, 'Mare')).toBe('Mare')
  })
})

describe('pente', () => {
  const ligne: [number, number][] = [[0, 0], [40, 0]]

  it('de niveau, en pente vers le trop-plein, ou trop-plein trop haut', () => {
    expect(textePente(decrire(baissiere(1, ligne), () => 10))).toBe('De niveau')
    const descend = decrire(baissiere(1, ligne), (p) => 10 - p.x / 100)
    expect(descend.pentePct).toBeCloseTo(1)
    expect(descend.pentesInversees).toEqual([])
    const monte = decrire(baissiere(1, ligne, { trop_plein: 'A' }), (p) => 10 - p.x / 100)
    expect(monte.pentePct).toBeCloseTo(-1)
    expect(monte.pentesInversees).toHaveLength(1)
    expect(textePente(decrire(baissiere(1, ligne), null))).toContain('inconnue')
  })

  it('situe et mesure la portion qui remonte', () => {
    // Descend de 0 à 10, remonte de 20 cm de 10 à 20, puis redescend.
    const sol = ({ x }: Point2D) => 10 + (x < 10 ? -x * 0.03 : x < 20 ? -0.3 + (x - 10) * 0.02 : -0.1 - (x - 20) * 0.03)
    const { pentesInversees } = decrire(baissiere(1, ligne), sol)
    expect(pentesInversees).toHaveLength(1)
    expect(pentesInversees[0].monteeM).toBeCloseTo(0.2)
    expect(pentesInversees[0].milieu.x).toBeCloseTo(15)
    expect(textePenteInversee(pentesInversees[0])).toBe('Pente inversée : le terrain remonte de 20 cm sur 10 m')
  })

  it('ignore les ondulations de moins de 5 cm', () => {
    expect(decrire(baissiere(1, ligne), (p) => 10 + 0.02 * Math.sin(p.x)).pentesInversees).toEqual([])
  })

  it('sans trop-plein, juge vers le bout le plus bas', () => {
    const d = decrire(baissiere(1, ligne, { trop_plein: null }), (p) => 10 + p.x / 100)
    expect(d.pentesInversees).toEqual([])
    expect(d.pentePct).toBeCloseTo(1)
  })
})

describe('point clé', () => {
  // En grille, y descend : l'amont est vers −y quand l'altitude baisse avec y.
  const versant = (p: Point2D) => 10 - p.y / 10
  it('au creux du vallon, sinon au milieu', () => {
    const creux = decrire(baissiere(1, [[0, 0], [12, -6], [40, 0]]), versant)
    expect(creux.pointCle.x).toBeCloseTo(12, 0)
    const eperon = decrire(baissiere(1, [[0, 0], [12, 6], [40, 0]]), versant)
    expect(eperon.pointCle.x).toBeGreaterThan(15)
    expect(decrire(baissiere(1, [[0, 0], [40, 0]]), null).pointCle).toEqual({ x: 20, y: 0 })
  })
})

describe('cascades', () => {
  const versant = (p: Point2D) => 10 - p.y / 10
  const haut = baissiere(1, [[0, 0], [30, 0]], {}, { parent_id: 9 })
  const bas = baissiere(2, [[0, 10], [35, 10]], { trop_plein: 'A' }, { parent_id: 9 })
  const decrites = (sol: ((p: Point2D) => number) | null) =>
    new Map([haut, bas].map((e) => [e.id, decrire(e, sol)]))

  it('descend du trop-plein à la baissière suivante', () => {
    const r = cascades([haut, bas], decrites(versant), versant, 1)
    expect(r.get(1)!.versId).toBe(2)
    const bout = r.get(1)!.chemin.at(-1)!
    expect(bout.x).toBeCloseTo(30)
    expect(bout.y).toBeCloseTo(10)
    // La dernière montre seulement le sens de sortie.
    expect(r.get(2)!.versId).toBeNull()
    expect(r.get(2)!.chemin.at(-1)!.y).toBeCloseTo(13)
  })

  it('sans relief, relie à la suivante de la zone', () => {
    const r = cascades([haut, bas], decrites(null), null, 1)
    expect(r.get(1)).toEqual({ chemin: [{ x: 30, y: 0 }, { x: 30, y: 10 }], versId: 2 })
    expect(r.has(2)).toBe(false)
  })
})

describe('sol lissé', () => {
  it('garde la pente et efface le micro-relief', () => {
    const n = 81
    const altitudes = Float32Array.from({ length: n * n }, (_, k) => {
      const [i, j] = [Math.floor(k / n), k % n]
      return 50 - j * 0.05 + (i + j) % 2 * 0.1
    })
    const mnt = { nb_lignes: n, nb_colonnes: n, pas_m: 0.5, origine_est_m: -20, origine_nord_m: 20 }
    const sol = creerSolLisse({ mnt, altitudes } as ReliefTerrain, [], { taille_cellule_m: 1, rotation_deg: 0 } as Terrain)
    expect(sol({ x: 0, y: 0 }) - sol({ x: 5, y: 0 })).toBeCloseTo(0.5, 1)
    expect(Math.abs(sol({ x: 0.5, y: 0 }) - sol({ x: 0.5, y: 0.5 }))).toBeLessThan(0.03)
  })
})
