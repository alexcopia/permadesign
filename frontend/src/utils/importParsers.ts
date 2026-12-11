// Parsing côté client des fichiers d'import (GeoJSON / CSV) vers le payload
// normalisé attendu par l'API. Coordonnées GPS = [lat, lon] (+ altitude
// facultative) ; grille = [x, y]. L'identifiant de chaque objet (`id_source`)
// rend le réimport idempotent : l'élément lié est mis à jour, pas dupliqué.

import type { ImportElementIn } from '../api/client'

export type Systeme = 'gps' | 'grille'
export interface Analyse {
  systeme: Systeme
  elements: ImportElementIn[]
}

type Coordonnee = NonNullable<ImportElementIn['coords']>[number]

// GeoJSON [lon, lat(, alt)] → [lat, lon(, alt)].
function versLatLon(c: number[]): Coordonnee {
  return c.length >= 3 && Number.isFinite(c[2]) ? [c[1], c[0], c[2]] : [c[1], c[0]]
}

function identifiant(v: unknown): string | null {
  return v === null || v === undefined || v === '' ? null : String(v)
}

// GeoJSON : coordonnées [lon, lat] → renvoyées en [lat, lon] (système GPS).
export function parserGeoJSON(texte: string): Analyse {
  const doc = JSON.parse(texte)
  const features = doc.type === 'FeatureCollection' ? doc.features : [doc]
  const elements: ImportElementIn[] = []
  for (const f of features ?? []) {
    const geom = f.geometry ?? f
    const props = f.properties ?? {}
    const nom = props.nom ?? props.name ?? null
    const typeSlug = props.type ?? props.type_catalogue ?? null
    const id_source = identifiant(f.id ?? props.id ?? props.identifiant ?? props.ref)
    if (geom.type === 'Point') {
      elements.push({ type: typeSlug, nom, id_source, primitive: 'point', coords: [versLatLon(geom.coordinates)] })
    } else if (geom.type === 'LineString') {
      elements.push({
        type: typeSlug,
        nom,
        id_source,
        primitive: 'ligne',
        coords: geom.coordinates.map(versLatLon),
      })
    } else if (geom.type === 'Polygon') {
      elements.push({
        type: typeSlug,
        nom,
        id_source,
        primitive: 'polygone',
        coords: geom.coordinates[0].map(versLatLon),
      })
    }
  }
  return { systeme: 'gps', elements }
}

// CSV : en-tête lat/lon (→ GPS) ou x/y (→ grille), + type, nom, id,
// altitude (GPS). Points.
export function parserCSV(texte: string): Analyse {
  const lignes = texte
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  if (lignes.length < 2) return { systeme: 'gps', elements: [] }
  const entete = lignes[0].split(',').map((c) => c.trim().toLowerCase())
  const idx = (noms: string[]) => entete.findIndex((c) => noms.includes(c))
  const iLat = idx(['lat', 'latitude'])
  const iLon = idx(['lon', 'lng', 'longitude'])
  const iX = idx(['x'])
  const iY = idx(['y'])
  const iType = idx(['type', 'type_catalogue'])
  const iNom = idx(['nom', 'name'])
  const iId = idx(['id', 'identifiant', 'ref', 'point'])
  const iAlt = idx(['alt', 'altitude', 'z', 'ele'])
  const gps = iLat >= 0 && iLon >= 0
  const elements: ImportElementIn[] = []
  for (const ligne of lignes.slice(1)) {
    const cells = ligne.split(',').map((c) => c.trim())
    const a = gps ? parseFloat(cells[iLat]) : parseFloat(cells[iX])
    const b = gps ? parseFloat(cells[iLon]) : parseFloat(cells[iY])
    if (Number.isNaN(a) || Number.isNaN(b)) continue
    const alt = gps && iAlt >= 0 ? parseFloat(cells[iAlt]) : NaN
    elements.push({
      type: iType >= 0 ? cells[iType] || null : null,
      nom: iNom >= 0 ? cells[iNom] || null : null,
      id_source: iId >= 0 ? identifiant(cells[iId]) : null,
      primitive: 'point',
      coords: [Number.isNaN(alt) ? [a, b] : [a, b, alt]],
    })
  }
  return { systeme: gps ? 'gps' : 'grille', elements }
}

export function analyserFichier(nom: string, texte: string): Analyse {
  return nom.toLowerCase().endsWith('.csv') ? parserCSV(texte) : parserGeoJSON(texte)
}

// --- Modèles d'exemple (à télécharger depuis la modale d'import) ----------
// Coordonnées autour du tiers-lieu de démonstration. Sans `type`, l'élément est
// créé en « élément libre ». Pour des coordonnées de grille, remplacer lat/lon
// par x/y (CSV) — le système est alors « grille ».

export const MODELE_CSV = `id,type,nom,lat,lon,altitude
P1,guilde,Pommier,47.6866,-0.8724,43.7
P2,mare,Bassin,47.68655,-0.87255,43.1
P3,,Élément libre (à typer),47.6867,-0.8723,
`

export const MODELE_GEOJSON = JSON.stringify(
  {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [-0.8724, 47.6866] },
        properties: { id: 'P1', type: 'guilde', nom: 'Pommier' },
      },
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [-0.8726, 47.68655] },
        properties: { nom: 'Élément libre (à typer)' },
      },
      {
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: [[-0.8724, 47.6866], [-0.872, 47.6864]] },
        properties: { type: 'chemin', nom: 'Sentier' },
      },
      {
        type: 'Feature',
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [-0.8722, 47.6868],
              [-0.8718, 47.6868],
              [-0.8718, 47.6865],
              [-0.8722, 47.6868],
            ],
          ],
        },
        properties: { type: 'zone_permacole', nom: 'Zone A' },
      },
    ],
  },
  null,
  2,
)
