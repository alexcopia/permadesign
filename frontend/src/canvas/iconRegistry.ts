import type { TypeCatalogue } from '../api/client'

// Icônes = données de configuration portées par le catalogue serveur (spec 13.3),
// jamais codées en dur dans les composants. Ce module ne fait que les résoudre.

export interface IconeRendu {
  couleur: number
  couleurContour: number
  forme: 'cercle' | 'goutte' | 'carre' | 'trait' | 'losange' | 'etoile'
  pointille: boolean
}

const DEFAUT: IconeRendu = {
  couleur: 0x8d8577,
  couleurContour: 0x6b6457,
  forme: 'cercle',
  pointille: false,
}

function hexVersNombre(hex: unknown, defaut: number): number {
  if (typeof hex !== 'string') return defaut
  const parse = Number.parseInt(hex.replace('#', ''), 16)
  return Number.isFinite(parse) ? parse : defaut
}

export function iconeDuType(type: TypeCatalogue | undefined): IconeRendu {
  if (!type) return DEFAUT
  const icone = (type.icone ?? {}) as Record<string, unknown>
  return {
    couleur: hexVersNombre(icone.couleur, DEFAUT.couleur),
    couleurContour: hexVersNombre(icone.couleur_contour, DEFAUT.couleurContour),
    forme: (icone.forme as IconeRendu['forme']) ?? DEFAUT.forme,
    pointille: Boolean(icone.pointille),
  }
}

export const COULEUR_SELECTION = 0xc07b3a
export const COULEUR_FOND = 0xf6f3ec
export const COULEUR_SOL = 0xece5d3
export const COULEUR_GRILLE = 0xd9d2c0
export const COULEUR_FLUX = 0x55677a
export const COULEUR_BADGE = 0x3d6b99 // bleu, jamais rouge/vert (spec 13.4)

// Zones permacoles : dégradé mono-teinte, variation de clarté uniquement
// (spec 13.4) — vert très pâle (zone 0) à vert profond (zone 6).
export function couleurZonePermacole(numero: number | null): number {
  const n = Math.max(0, Math.min(6, numero ?? 3))
  const t = n / 6
  // Interpolation en HSL à teinte et saturation fixes (110°, 30 %).
  const clarte = 0.88 - t * 0.55
  return hslVersNombre(110, 0.3, clarte)
}

export const COULEUR_ZONE_FONCTIONNELLE = 0x7c8fa0 // bleu-gris désaturé (spec 13.4)

function hslVersNombre(h: number, s: number, l: number): number {
  const c = (1 - Math.abs(2 * l - 1)) * s
  const hp = h / 60
  const x = c * (1 - Math.abs((hp % 2) - 1))
  let [r, g, b] = [0, 0, 0]
  if (hp < 1) [r, g, b] = [c, x, 0]
  else if (hp < 2) [r, g, b] = [x, c, 0]
  else if (hp < 3) [r, g, b] = [0, c, x]
  else if (hp < 4) [r, g, b] = [0, x, c]
  else if (hp < 5) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  const m = l - c / 2
  const canal = (v: number) => Math.round((v + m) * 255)
  return (canal(r) << 16) + (canal(g) << 8) + canal(b)
}
