import { describe, expect, it } from 'vitest'

import {
  analyserFichier,
  MODELE_CSV,
  MODELE_GEOJSON,
  parserCSV,
  parserGeoJSON,
} from './importParsers'

describe('parserGeoJSON', () => {
  it('convertit [lon,lat] en [lat,lon] et lit les propriétés', () => {
    const geo = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [-0.8724, 47.6866] },
          properties: { type: 'guilde', nom: 'Pommier' },
        },
        {
          type: 'Feature',
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [0, 0],
                [1, 0],
                [1, 1],
                [0, 0],
              ],
            ],
          },
          properties: {},
        },
      ],
    })
    const a = parserGeoJSON(geo)
    expect(a.systeme).toBe('gps')
    expect(a.elements).toHaveLength(2)
    expect(a.elements[0]).toMatchObject({ type: 'guilde', nom: 'Pommier', primitive: 'point' })
    expect(a.elements[0].coords[0]).toEqual([47.6866, -0.8724]) // [lat, lon]
    expect(a.elements[1].primitive).toBe('polygone')
    expect(a.elements[1].type).toBeNull()
  })
})

describe('parserCSV', () => {
  it('détecte GPS via lat/lon', () => {
    const a = parserCSV('type,nom,lat,lon\nguilde,Pommier,47.6866,-0.8724\n,Libre,47.69,-0.87')
    expect(a.systeme).toBe('gps')
    expect(a.elements).toHaveLength(2)
    expect(a.elements[0]).toMatchObject({ type: 'guilde', nom: 'Pommier', primitive: 'point' })
    expect(a.elements[0].coords[0]).toEqual([47.6866, -0.8724])
    expect(a.elements[1].type).toBeNull()
  })

  it('détecte la grille via x/y', () => {
    const a = parserCSV('x,y,nom\n12.5,-3,P1')
    expect(a.systeme).toBe('grille')
    expect(a.elements[0].coords[0]).toEqual([12.5, -3])
  })
})

describe('analyserFichier', () => {
  it('route .csv vers le parseur CSV', () => {
    expect(analyserFichier('pts.csv', 'x,y\n1,2').systeme).toBe('grille')
  })
})

describe('modèles téléchargeables', () => {
  it('le modèle CSV se parse (2 typés + 1 libre)', () => {
    const a = parserCSV(MODELE_CSV)
    expect(a.systeme).toBe('gps')
    expect(a.elements).toHaveLength(3)
    expect(a.elements[0].type).toBe('guilde')
    expect(a.elements[2].type).toBeNull()
  })

  it('le modèle GeoJSON se parse (point, ligne, polygone)', () => {
    const a = parserGeoJSON(MODELE_GEOJSON)
    expect(a.elements).toHaveLength(4)
    expect(a.elements.map((e) => e.primitive)).toEqual(['point', 'point', 'ligne', 'polygone'])
  })
})

describe('identifiants et altitude (import idempotent)', () => {
  it('GeoJSON : id de feature ou propriété, altitude conservée', () => {
    const geo = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', id: 7, geometry: { type: 'Point', coordinates: [-0.87, 47.68, 43.5] }, properties: {} },
        { type: 'Feature', geometry: { type: 'Point', coordinates: [-0.87, 47.68] }, properties: { ref: 'B2' } },
      ],
    })
    const a = parserGeoJSON(geo)
    expect(a.elements[0]).toMatchObject({ id_source: '7', coords: [[47.68, -0.87, 43.5]] })
    expect(a.elements[1]).toMatchObject({ id_source: 'B2', coords: [[47.68, -0.87]] })
  })

  it('CSV : colonnes id et altitude', () => {
    const a = parserCSV('id,lat,lon,altitude\nP1,47.68,-0.87,43.2\nP2,47.69,-0.88,')
    expect(a.elements.map((e) => e.id_source)).toEqual(['P1', 'P2'])
    expect(a.elements[0].coords).toEqual([[47.68, -0.87, 43.2]])
    expect(a.elements[1].coords).toEqual([[47.69, -0.88]])
  })
})
