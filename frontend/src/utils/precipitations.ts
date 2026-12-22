// Pluies mensuelles du terrain (spec 11.4) : séries, graduations et saisie. Pur.

import type { Precipitations, PrecipitationsSaisie } from '../api/client'

export const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']

export type CleSerie = 'moyennes' | 'decennales' | 'centennales'

export const SERIES: { cle: CleSerie; libelle: string; detail: string }[] = [
  { cle: 'moyennes', libelle: 'Moyenne', detail: 'Pluie moyenne du mois' },
  { cle: 'decennales', libelle: 'Décennale', detail: 'Pluie du mois dépassée en moyenne une année sur 10' },
  { cle: 'centennales', libelle: 'Centennale', detail: 'Pluie du mois dépassée en moyenne une année sur 100' },
]

export type Mensuelles = Pick<PrecipitationsSaisie, CleSerie>
// Saisie en cours, telle que tapée.
export type Grille = Record<CleSerie, string[]>

// Graduations rondes de 0 jusqu'au-dessus du maximum, cinq intervalles au plus.
export function graduations(max: number): number[] {
  if (!(max > 0)) return [0, 10]
  const brut = max / 5
  const puissance = 10 ** Math.floor(Math.log10(brut))
  const pas = [1, 2, 5, 10].map((k) => k * puissance).find((p) => p >= brut * (1 - 1e-9))!
  return Array.from({ length: Math.ceil(max / pas - 1e-9) + 1 }, (_, i) => Math.round(i * pas * 1000) / 1000)
}

export const versGrille = (p: Mensuelles): Grille => ({
  moyennes: p.moyennes.map(String),
  decennales: p.decennales.map(String),
  centennales: p.centennales.map(String),
})

const versNombre = (texte: string): number => {
  const net = texte.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')
  return net === '' ? NaN : Number(net)
}

const versNombres = (textes: string[], defaut: number) =>
  textes.map((t) => {
    const v = versNombre(t)
    return Number.isFinite(v) && v >= 0 ? v : defaut
  })

// Valeurs de la grille ; ce qui n'est pas (encore) un nombre compte pour `defaut`.
export const versMensuelles = (g: Grille, defaut = 0): Mensuelles => ({
  moyennes: versNombres(g.moyennes, defaut),
  decennales: versNombres(g.decennales, defaut),
  centennales: versNombres(g.centennales, defaut),
})

// Colle un bloc copié d'un tableur à partir d'une case. Null s'il n'y a qu'une
// valeur (collage ordinaire). Douze mois copiés en ligne se collent en colonne.
export function coller(g: Grille, mois: number, serie: number, texte: string): Grille | null {
  let bloc = texte
    .replace(/\r?\n$/, '')
    .split(/\r?\n/)
    .map((l) => l.split(/[\t;]/).map((c) => c.trim()))
  if (bloc.length === 1 && bloc[0].length === 1) return null
  if (bloc.length <= SERIES.length && bloc[0].length > SERIES.length) {
    bloc = bloc[0].map((_, i) => bloc.map((l) => l[i] ?? ''))
  }
  const suite: Grille = { moyennes: [...g.moyennes], decennales: [...g.decennales], centennales: [...g.centennales] }
  bloc.forEach((ligne, i) =>
    ligne.forEach((cellule, j) => {
      const cible = SERIES[serie + j]
      const v = versNombre(cellule)
      if (cible && mois + i < MOIS.length && Number.isFinite(v)) suite[cible.cle][mois + i] = String(v)
    }),
  )
  return suite
}

// Mois où une pluie plus rare est saisie plus faible qu'une pluie courante.
export function moisIncoherents(p: Mensuelles): string[] {
  return MOIS.filter((_, i) => p.moyennes[i] > p.decennales[i] || p.decennales[i] > p.centennales[i])
}

// Référence enregistrée si rien n'est saisi : des valeurs retouchées ne doivent
// plus passer pour l'estimation.
export function referenceRetenue(saisie: string, depart: Precipitations): string {
  const texte = saisie.trim()
  if (texte || depart.origine === 'manuel') return texte
  return 'Estimation de PermaDesign, modifiée à la main.'
}
