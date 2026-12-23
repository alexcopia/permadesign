import type { TypeCatalogue } from '../api/client'

// Icônes = données de configuration portées par le catalogue serveur (spec 13.3),
// jamais codées en dur dans les composants. Ce module ne fait que les résoudre.

export interface IconeRendu {
  couleur: number
  couleurContour: number
  forme: 'cercle' | 'goutte' | 'carre' | 'trait' | 'losange' | 'etoile'
  pointille: boolean
  // Trait des lignes (px) ; à défaut, celui du plan. Voir utils/semiologie.ts.
  epaisseur?: number
  tirets?: [number, number]
  opacite?: number
  // Trame d'une zone de contrainte, et son orientation (degrés).
  trame?: 'hachures' | 'croisees' | 'vent'
  angle?: number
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
    ...(typeof icone.epaisseur === 'number' && { epaisseur: icone.epaisseur }),
    ...(typeof icone.trame === 'string' && { trame: icone.trame as IconeRendu['trame'] }),
    ...(typeof icone.angle === 'number' && { angle: icone.angle }),
  }
}

export const COULEUR_SELECTION = 0xc07b3a
export const COULEUR_FOND = 0xf6f3ec
export const COULEUR_SOL = 0xece5d3
export const COULEUR_GRILLE = 0xd9d2c0
export const COULEUR_FLUX = 0x55677a
// Alerte de conception (pente inversée) : ambre cerné de brun.
export const COULEUR_ALERTE = 0xf2b632
export const COULEUR_ALERTE_TRAIT = 0x5c4410
// Baissières : repères et chemin de l'eau en excès.
export const COULEUR_BAISSIERE = 0x2f5266
// Longueur à l'écran (px) à partir de laquelle elle porte son repère.
export const BAISSIERE_LISIBLE_PX = 90
export const COULEUR_BADGE = 0x3d6b99 // bleu, jamais rouge/vert (spec 13.4)
// Pastille « ressources liées par l'ERP » : rond (≠ triangle du signalement),
// teinte bois, jamais rouge/vert (spec 13.4).
export const COULEUR_RESSOURCES = 0x8a6a3e
// Commentaires des lecteurs (icône du plan) : non lus en orangé, lus en papier.
export const COULEUR_COMMENTAIRE_NON_LU = 0xd9822b
export const COULEUR_COMMENTAIRE_LU = 0xfdfbf5
export const COULEUR_COMMENTAIRE_TRAIT = 0x8a6a3e
// Coche des éléments dont tous les fils de commentaires sont traités.
export const COULEUR_COMMENTAIRE_TRAITE = 0x4f7a3a

// Zone 6 : nature à part (bleu ardoise), rendue en trame de hachures obliques
// par dessinerZone plutôt qu'en aplat.
export const COULEUR_ZONE_SIX = 0x5b7c99

// Contour/texte neutre et sombre des zones et de la parcelle (le numéro reste
// toujours porté par le texte, jamais par la seule couleur — spec 13.4).
export const COULEUR_CONTOUR_ZONE = 0x436d3b // vert olive sombre

// Échelle des zones permacoles : trois natures distinctes plutôt qu'un unique
// dégradé (spec 13.4, le numéro reste porté par le texte).
//   • zones < 1 — cœur anthropisé (bâti) : dégradé chaud rouge → orange ;
//   • zones 1 à < 6 — culture : dégradé vert clair → profond ;
//   • zone 6 — nature à part : bleu ardoise (trame, cf. dessinerZone).
export function couleurZonePermacole(numero: number | null): number {
  const n = numero ?? 3
  if (n < 0.5) return 0xa8342b // habitat, cœur bâti — rouge brique saturé
  if (n < 0.75) return 0xbf5f2e // travail, atelier — rouge-orangé
  if (n < 1) return 0xe6b389 // terrasse, stationnement — orange pâle
  if (n >= 6) return COULEUR_ZONE_SIX // bleu ardoise
  // Culture : dégradé vert, clarté décroissante de la zone 1 vers la zone 6.
  const t = (Math.min(n, 6) - 1) / 5
  return hslVersNombre(112, 0.32, 0.8 - t * 0.46)
}

// Assombrit une couleur (contours dérivés du remplissage de chaque zone).
export function assombrir(couleur: number, facteur = 0.62): number {
  const r = Math.round(((couleur >> 16) & 0xff) * facteur)
  const v = Math.round(((couleur >> 8) & 0xff) * facteur)
  const b = Math.round((couleur & 0xff) * facteur)
  return (r << 16) + (v << 8) + b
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
