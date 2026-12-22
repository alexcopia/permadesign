// Logique des perspectives par défaut (calculées côté client), partagée entre le
// panneau de perspectives (LayersPanel) et le rapport ODT, pour garantir une
// définition unique des groupes.

import type { Catalogue, ElementScenario, ScenarioDetail } from '../api/client'

// Sous-catégories de Topologie : relief (forme du terrain) vs hydrographie (eau).
export const TYPES_RELIEF = new Set(['ligne_niveau', 'zone_pentue', 'fleche_pente'])

export function slugsTopologie(catalogue: Catalogue): Set<string> {
  return new Set(
    catalogue.types.filter((t) => t.categories_menu.includes('topologie')).map((t) => t.slug),
  )
}

type NatureZone = 'permacole' | 'fonctionnelle' | 'sol'

export interface AnalysePerspectives {
  estZone: (e: ElementScenario) => NatureZone | null
  estTopo: (e: ElementScenario) => boolean
  estTopoExclusif: (e: ElementScenario) => boolean
  guildes: ElementScenario[]
  infrastructures: ElementScenario[]
  zonesPermacoles: ElementScenario[]
  zonesFonctionnelles: ElementScenario[]
  zonesSol: ElementScenario[]
  topologie: ElementScenario[]
  relief: ElementScenario[]
  hydrographie: ElementScenario[]
}

// Répartition des éléments d'un scénario dans les perspectives par défaut.
// Les vues se recouvrent : un ouvrage hydraulique (WRK) est à la fois dans
// Infrastructures et dans Topologie ; un élément naturel (CMP topo) n'est
// que dans Topologie.
export function analysePerspectives(
  scenario: ScenarioDetail,
  catalogue: Catalogue,
): AnalysePerspectives {
  const typesParSlug = new Map(catalogue.types.map((t) => [t.slug, t]))
  const estZone = (e: ElementScenario) =>
    (typesParSlug.get(e.type_catalogue)?.est_zone ?? null) as NatureZone | null
  const slugsTopo = slugsTopologie(catalogue)
  const estTopo = (e: ElementScenario) => slugsTopo.has(e.type_catalogue)
  const estTopoExclusif = (e: ElementScenario) => estTopo(e) && e.categorie_erp !== 'WRK'
  const els = scenario.elements
  return {
    estZone,
    estTopo,
    estTopoExclusif,
    guildes: els.filter((e) => !estZone(e) && e.categorie_erp === 'GLD'),
    infrastructures: els.filter(
      (e) => !estZone(e) && e.categorie_erp !== 'GLD' && !estTopoExclusif(e),
    ),
    zonesPermacoles: els.filter((e) => estZone(e) === 'permacole'),
    zonesFonctionnelles: els.filter((e) => estZone(e) === 'fonctionnelle'),
    zonesSol: els.filter((e) => estZone(e) === 'sol'),
    topologie: els.filter(estTopo),
    relief: els.filter((e) => estTopo(e) && TYPES_RELIEF.has(e.type_catalogue)),
    hydrographie: els.filter((e) => estTopo(e) && !TYPES_RELIEF.has(e.type_catalogue)),
  }
}
