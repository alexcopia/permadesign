import type { Terrain } from '../api/client'
import { grilleVersLocal, localVersGps, type PointLocal } from './geo'

// Calque du cadastre : Parcellaire Express (PCI) de la DGFiP et de l'IGN, servi par la
// Géoplateforme (public, sans clé, France). Licence Ouverte 2.0 : source à afficher.
// Tracé fiscal, indicatif : il ne prouve pas une limite de propriété.
export const SOURCE_CADASTRE = 'Cadastre : DGFiP, IGN – Géoplateforme'

// Sélecteurs de lieu (Leaflet) : tuiles prêtes à l'emploi.
export const TUILES_CADASTRE =
  'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=CADASTRALPARCELS.PARCELLAIRE_EXPRESS' +
  '&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/png&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}'

// Plan et 3D : une image à la demande, dessinée d'après les vecteurs, nette à toute échelle.
const URL_WMS = 'https://data.geopf.fr/wms-v/ows'

// Rectangle en mètres est / nord depuis l'ancrage du terrain.
export interface EmpriseLocale {
  estMin: number
  estMax: number
  nordMin: number
  nordMax: number
}

export interface DemandeCadastre {
  emprise: EmpriseLocale
  largeur: number // px
  hauteur: number
}

export function empriseLocale(points: PointLocal[]): EmpriseLocale {
  return {
    estMin: Math.min(...points.map((p) => p.est)),
    estMax: Math.max(...points.map((p) => p.est)),
    nordMin: Math.min(...points.map((p) => p.nord)),
    nordMax: Math.max(...points.map((p) => p.nord)),
  }
}

export function elargir(e: EmpriseLocale, marge: number): EmpriseLocale {
  return { estMin: e.estMin - marge, estMax: e.estMax + marge, nordMin: e.nordMin - marge, nordMax: e.nordMax + marge }
}

function croiser(a: EmpriseLocale, b: EmpriseLocale): EmpriseLocale | null {
  const e = {
    estMin: Math.max(a.estMin, b.estMin),
    estMax: Math.min(a.estMax, b.estMax),
    nordMin: Math.max(a.nordMin, b.nordMin),
    nordMax: Math.min(a.nordMax, b.nordMax),
  }
  return e.estMin < e.estMax && e.nordMin < e.nordMax ? e : null
}

// Taille de l'image pour `pxParM` pixels par mètre, au plus `coteMax` px de côté.
export function demandeCadastre(emprise: EmpriseLocale, pxParM: number, coteMax: number): DemandeCadastre {
  const [l, h] = [emprise.estMax - emprise.estMin, emprise.nordMax - emprise.nordMin]
  const echelle = Math.min(pxParM, coteMax / Math.max(l, h))
  return { emprise, largeur: Math.max(1, Math.round(l * echelle)), hauteur: Math.max(1, Math.round(h * echelle)) }
}

// Le terrain et ses alentours : ses voisins aident à caler une limite.
export function abordsDuTerrain(contour: number[][], terrain: Pick<Terrain, 'taille_cellule_m' | 'rotation_deg'>): EmpriseLocale {
  const e = empriseLocale(contour.map(([x, y]) => grilleVersLocal({ x, y }, terrain)))
  return elargir(e, Math.max(100, 0.5 * Math.max(e.estMax - e.estMin, e.nordMax - e.nordMin)))
}

// Image à demander pour ce qui est à l'écran (`vue`), un peu élargi pour les petits
// déplacements. `actuelle` si elle convient encore ; null si rien n'est à montrer.
export function demandePourVue(
  vue: EmpriseLocale,
  abords: EmpriseLocale,
  pxParM: number,
  actuelle: DemandeCadastre | null,
): DemandeCadastre | null {
  const utile = croiser(vue, abords)
  if (!utile) return null
  const marge = 0.25 * Math.max(vue.estMax - vue.estMin, vue.nordMax - vue.nordMin)
  const demande = demandeCadastre(croiser(elargir(vue, marge), abords)!, pxParM, 2048)
  if (!actuelle) return demande
  const a = actuelle.emprise
  const couvre =
    a.estMin <= utile.estMin && a.estMax >= utile.estMax && a.nordMin <= utile.nordMin && a.nordMax >= utile.nordMax
  const finesse = (d: DemandeCadastre) => d.largeur / (d.emprise.estMax - d.emprise.estMin)
  const rapport = finesse(demande) / finesse(actuelle)
  return couvre && rapport < 1.4 && rapport > 0.5 ? actuelle : demande
}

// La base locale est linéaire en latitude et en longitude (utils/geo.ts), comme l'image
// demandée en EPSG:4326 : elle se pose sur le terrain sans déformation.
export function urlCadastre({ emprise, largeur, hauteur }: DemandeCadastre, ancrage: Pick<Terrain, 'ancrage_lat' | 'ancrage_lon'>): string {
  const so = localVersGps({ est: emprise.estMin, nord: emprise.nordMin }, ancrage)
  const ne = localVersGps({ est: emprise.estMax, nord: emprise.nordMax }, ancrage)
  // En WMS 1.3.0, EPSG:4326 s'écrit latitude d'abord.
  const bbox = [so.lat, so.lon, ne.lat, ne.lon].map((v) => v.toFixed(8)).join()
  return (
    `${URL_WMS}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=CADASTRALPARCELS.PCI_VECTEUR&STYLES=` +
    `&CRS=EPSG:4326&BBOX=${bbox}&WIDTH=${largeur}&HEIGHT=${hauteur}&FORMAT=image/png&TRANSPARENT=TRUE`
  )
}
