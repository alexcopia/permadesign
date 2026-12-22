// Textes du dimensionnement des baissières (spec 6.7). Pur : le calcul est fait par
// le serveur (services/hydraulique.py).

import type { HydrauliqueBaissiere } from '../api/client'
import type { SystemeUnites } from '../state/uiStore'
import { formatterSurfaceM2 } from './unites'

const nombre = (v: number, decimales: number) =>
  v.toLocaleString('fr-FR', { maximumFractionDigits: decimales, minimumFractionDigits: 0 })

// Deux chiffres significatifs utiles : ce sont des ordres de grandeur.
const estimation = (v: number) => nombre(v, v < 10 ? 1 : 0)

export const formaterDebit = (lParS: number) => `${estimation(lParS)} L/s`
export const formaterVolume = (m3: number) => `${estimation(m3)} m³`

export const LIBELLES_PLUIE: Record<HydrauliqueBaissiere['debits'][number]['pluie'], string> = {
  seche: 'Période sèche',
  humide: 'Période humide',
  decennale: 'Décennale',
  centennale: 'Centennale',
}

export function volumeDe(b: HydrauliqueBaissiere, ans: number) {
  return b.volumes.find((v) => v.retour_ans === ans)
}

// Part de l'eau reçue que la baissière garde (0 à 1).
export function partRetenue(b: HydrauliqueBaissiere, ans: number): number {
  const v = volumeDe(b, ans)
  const recu = v ? v.ruissele_m3 + v.recu_m3 : 0
  return v && recu > 0 ? 1 - v.excedent_m3 / recu : 1
}

// Constat en clair sur la capacité de la baissière.
export function verdict(b: HydrauliqueBaissiere): { suffisante: boolean; texte: string } {
  if (partRetenue(b, 100) >= 1) return { suffisante: true, texte: 'Retient même la pluie centennale.' }
  if (partRetenue(b, 10) >= 1) return { suffisante: true, texte: 'Retient la pluie décennale ; déborde à la centennale.' }
  const part = `Retient ${nombre(100 * partRetenue(b, 10), 0)} % de la pluie décennale`
  const profondeur = b.profondeur_decennale_m
  // Au-delà des dimensions usuelles, creuser n'est plus la réponse.
  const conseil =
    profondeur != null && profondeur <= 0.6
      ? `il faudrait ${nombre(profondeur, 2)} m de profondeur pour tout garder`
      : 'élargissez-la, ou ajoutez une baissière en amont'
  return { suffisante: false, texte: `${part} ; ${conseil}.` }
}

const ORIGINES_SURFACE: Record<HydrauliqueBaissiere['origine_surface'], string> = {
  relief: 'd’après le relief',
  saisie: 'saisie',
  espacement: 'd’après l’espacement, faute de relief',
}

export const texteSurface = (b: HydrauliqueBaissiere, unites: SystemeUnites) =>
  `${formatterSurfaceM2(Math.round(b.surface_alimentation_m2), unites)} (${ORIGINES_SURFACE[b.origine_surface]})`

// Composition du bassin : nom, part s'il y en a plusieurs, mention éventuelle.
function texteParts(parts: { nom: string; part: number; mention: string | false }[]): string {
  return parts
    .map(({ nom, part, mention }) => {
      // Une part infime reste dite, sans paraître nulle.
      const pct = part < 0.01 ? '< 1' : nombre(100 * part, 0)
      return `${nom}${parts.length > 1 ? ` ${pct}\u00a0%` : ''}${mention ? ` (${mention})` : ''}`
    })
    .join(', ')
}

// Couverture du sol du bassin, d'après les zones permacoles ou la saisie.
export const texteCouvertures = (b: HydrauliqueBaissiere) =>
  texteParts(b.couvertures.map((c) => ({ nom: c.couverture, part: c.part, mention: c.supposee && 'supposé' })))

// Types de sol du bassin, d'après les zones de sol, la fiche du terrain ou la saisie.
export const texteSols = (b: HydrauliqueBaissiere) =>
  texteParts(b.sols.map((s) => ({ nom: s.sol, part: s.part, mention: b.sols.length > 1 && s.general && 'sol général' })))

export function aideSols(b: HydrauliqueBaissiere): string {
  const infiltration = `Sous la baissière, l’eau s’infiltre à ${nombre(b.hypotheses.infiltration_mm_h, 1)} mm/h.`
  const general = b.sols.some((s) => s.general)
    ? ' Hors des zones de sol dessinées sur le plan, c’est le sol de la fiche du terrain.'
    : ''
  return `Sol de la surface d’alimentation. ${infiltration}${general}`
}

// Infobulle : le ruissellement que chaque couverture apporte.
export function aideCouvertures(b: HydrauliqueBaissiere): string {
  const taux = b.couvertures.map((c) => `${c.couverture.toLowerCase()} ${nombre(100 * c.coefficient, 0)} %`)
  const suppose = b.couvertures.some((c) => c.supposee)
    ? ' Supposé : hors des zones permacoles dont la couverture du sol est renseignée.'
    : ''
  return `Ruissellement d’une pluie décennale, selon le sol et la pente : ${taux.join(', ')}.${suppose}`
}

// Bilan d'une zone : la somme de ses baissières, sans compter deux fois l'eau
// qu'elles se transmettent.
export function bilanZone(baissieres: HydrauliqueBaissiere[]) {
  const ids = new Set(baissieres.map((b) => b.element_id))
  const somme = (f: (b: HydrauliqueBaissiere) => number) => baissieres.reduce((s, b) => s + f(b), 0)
  const bilan = (ans: number) => ({
    ruissele: somme((b) => volumeDe(b, ans)?.ruissele_m3 ?? 0),
    sorti: somme((b) => (b.vers_id != null && ids.has(b.vers_id) ? 0 : (volumeDe(b, ans)?.excedent_m3 ?? 0))),
  })
  return {
    capacite: somme((b) => b.capacite_m3),
    decennale: bilan(10),
    centennale: bilan(100),
    debordent: baissieres.filter((b) => partRetenue(b, 10) < 1),
  }
}

// Valeur retenue pour une hypothèse laissée vide sur la fiche.
export function valeurRetenue(b: HydrauliqueBaissiere | undefined, cle: string): string | undefined {
  const valeur = (b?.hypotheses as Record<string, unknown> | undefined)?.[cle]
  if (!b || valeur == null) return undefined
  const estimee = b.hypotheses.estimees.includes(cle)
  if (cle === 'occupation' && estimee) return `Estimé : ${texteCouvertures(b)}`
  if (cle === 'type_sol' && estimee) return `Estimé : ${texteSols(b)}`
  const texte = typeof valeur === 'number' ? nombre(valeur, estimee && cle === 'infiltration_mm_h' ? 1 : 3) : String(valeur)
  return estimee ? `Estimé : ${texte}` : `De la zone : ${texte}`
}
