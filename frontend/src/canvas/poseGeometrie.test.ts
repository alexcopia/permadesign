import { describe, expect, it } from 'vitest'

import {
  appliquerDefautsTopo,
  cercleOuEllipse,
  geometrieEnCoursDePose,
  geometrieTraceTerminee,
  rectangle,
} from './poseGeometrie'

describe('poseGeometrie', () => {
  it('cercle final arrondi, aperçu borné au rayon minimal', () => {
    expect(cercleOuEllipse('cercle', [0, 0], { x: 3, y: 4 }, true)).toEqual({
      type: 'cercle',
      centre_x: 0,
      centre_y: 0,
      rayon: 5,
    })
    const apercu = cercleOuEllipse('cercle', [0, 0], { x: 0.01, y: 0 }, false)
    expect(apercu.type === 'cercle' && apercu.rayon).toBe(0.15)
  })

  it('ellipse : petit axe à 60 %, orientée vers le point', () => {
    const g = cercleOuEllipse('ellipse', [0, 0], { x: 0, y: 10 }, false)
    expect(g).toMatchObject({ type: 'ellipse', rayon_x: 10, rayon_y: 6 })
    expect(g.type === 'ellipse' && g.rotation).toBeCloseTo(Math.PI / 2)
  })

  it('rectangle final : côté minimal imposé', () => {
    const g = rectangle([1, 1], { x: 1.05, y: 4 }, [1, 4])
    expect(g.type === 'polygone' && g.points).toEqual([
      [1, 1],
      [1.2, 1],
      [1.2, 4],
      [1, 4],
    ])
  })

  it('aperçu : rien pour un point ni avant le 2e point d’un polygone', () => {
    const curseur = { x: 5, y: 5 }
    expect(geometrieEnCoursDePose({ type: 'poulailler', primitive: 'point' }, undefined, [], curseur)).toBeNull()
    expect(geometrieEnCoursDePose({ type: 'serre', primitive: 'polygone' }, undefined, [[0, 0]], curseur)).toBeNull()
    const poly = geometrieEnCoursDePose({ type: 'mare', primitive: 'polygone' }, undefined, [[0, 0], [1, 0]], curseur)
    expect(poly).toMatchObject({ type: 'polygone', rayon_angles: 0.6 })
  })

  it('tracé terminé : polygone ≥ 3 points, ligne ≥ 2 points', () => {
    expect(geometrieTraceTerminee({ type: 'serre', primitive: 'polygone' }, [[0, 0], [1, 0]])).toBeNull()
    expect(geometrieTraceTerminee({ type: 'chemin', primitive: 'ligne' }, [[0, 0], [1, 0]])).toEqual({
      type: 'ligne',
      points: [[0, 0], [1, 0]],
      mode: 'angulaire',
    })
  })

  it('défauts topo : pente obligatoire, zone pentue arrondie', () => {
    const z = appliquerDefautsTopo({
      type_catalogue: 'zone_pentue',
      primitive_geometrique: 'polygone',
      geometrie: { type: 'polygone', points: [[0, 0], [1, 0], [1, 1]], rayon_angles: 0 },
    })
    expect(z.attributs).toMatchObject({ orientation_deg: 0 })
    expect(z.attributs?.pente_pct).toBeDefined()
    expect(z.geometrie.type === 'polygone' && z.geometrie.rayon_angles).toBe(1)
  })
})
