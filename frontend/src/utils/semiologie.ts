// Sémiologie du territoire (spec 15.3) : la couleur dit la nature d'une zone,
// l'épaisseur et le tireté hiérarchisent les lignes, la trame superpose les
// contraintes sans masquer ce qu'elles recouvrent. Règles pures, partagées par le
// plan, la 3D, les vignettes et la légende.

import type { ElementScenario, TypeCatalogue } from '../api/client'
import { iconeDuType, type IconeRendu } from '../canvas/iconRegistry'

type Attributs = ElementScenario['attributs'] | null | undefined

// --- Lignes hiérarchisées -------------------------------------------------------------

interface StyleLigne {
  epaisseur?: number
  tirets?: [number, number] | null // px ; null = trait plein
  couleur?: number
  opacite?: number
}

const RANGS: Record<string, Record<string, StyleLigne>> = {
  voie: { Structurante: { epaisseur: 7 }, Liaison: { epaisseur: 4 }, Desserte: { epaisseur: 2 } },
  limite: {
    Administrative: { epaisseur: 4, tirets: [16, 7] },
    Propriété: { epaisseur: 2, tirets: null },
    Protection: { epaisseur: 3, tirets: [3, 5] },
    Projet: { epaisseur: 2, tirets: [8, 6] },
  },
}
const TRAMES_ECOLOGIQUES: Record<string, number> = { Verte: 0x6aa35e, Bleue: 0x3f8fc4, 'Verte et bleue': 0x3a9d8c }
const TIRETS_CORRIDOR: Record<string, [number, number]> = { 'À restaurer': [20, 10], 'À créer': [6, 9] }

function styleLigne(slug: string, attributs: Attributs): StyleLigne {
  if (slug === 'corridor_ecologique') {
    return {
      couleur: TRAMES_ECOLOGIQUES[String(attributs?.trame)],
      tirets: TIRETS_CORRIDOR[String(attributs?.etat)] ?? null,
      opacite: 0.5,
    }
  }
  return RANGS[slug]?.[String(attributs?.rang)] ?? {}
}

// Rendu d'un élément : celui de son type, réglé par ses attributs.
export function iconeDElement(type: TypeCatalogue | undefined, attributs: Attributs): IconeRendu {
  const icone = iconeDuType(type)
  if (!type) return icone
  const { couleur, tirets, ...style } = styleLigne(type.slug, attributs)
  return {
    ...icone,
    ...style,
    ...(couleur !== undefined && { couleur }),
    ...(tirets !== undefined && { pointille: tirets !== null, tirets: tirets ?? undefined }),
  }
}

// --- Trames des contraintes --------------------------------------------------------------

const ECARTS_ALEA: Record<string, number> = { Faible: 18, Moyen: 12, Fort: 8, 'Très fort': 5 }
const ECART_DEFAUT = 12

// Écart entre deux hachures (px) : plus l'aléa est fort, plus la trame est serrée.
export const ecartHachures = (attributs: Attributs): number => ECARTS_ALEA[String(attributs?.alea)] ?? ECART_DEFAUT

const DIRECTIONS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO']

// Sens dans lequel souffle le vent, vecteur de la grille (nord = (sin t, −cos t)) ;
// null si son origine n'est pas dite.
export function directionVent(attributs: Attributs, rotationTerrainDeg: number): { x: number; y: number } | null {
  const rang = DIRECTIONS.indexOf(String(attributs?.origine))
  if (rang < 0) return null
  const azimut = (rang * Math.PI) / 4
  const t = (rotationTerrainDeg * Math.PI) / 180
  const [est, nord] = [-Math.sin(azimut), -Math.cos(azimut)]
  return { x: est * Math.cos(t) + nord * Math.sin(t), y: est * Math.sin(t) - nord * Math.cos(t) }
}

// Nombreuses et morcelées, les ombres se lisent à leur trame : ni la 3D ni le rapport ne
// les étiquettent.
export const OMBRE_PORTEE = 'ombre_portee'

// Ce que dit une zone de contexte, en étiquette : son nom ou son type, et ce qui la mesure.
export function etiquetteContexte(e: ElementScenario, type: TypeCatalogue | undefined): string {
  const a = e.attributs
  const nom = e.nom || type?.libelle || e.type_catalogue
  const saison = a?.saison ? String(a.saison).toLowerCase() : null
  const precision = [
    a?.alea && `aléa ${String(a.alea).toLowerCase()}`,
    a?.origine && `de ${a.origine}`,
    // Une ombre calculée porte déjà sa saison dans son nom.
    saison && !nom.toLowerCase().includes(saison) && saison,
    a?.part_jour_pct != null && `≥ ${Number(a.part_jour_pct).toLocaleString('fr-FR')} % du jour`,
  ].filter(Boolean)
  return precision.length > 0 ? `${nom} · ${precision.join(', ')}` : nom
}
