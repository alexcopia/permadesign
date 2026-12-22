// Zones de sol : elles décrivent le terrain (texture, profondeur, infiltration) et
// valent pour tous ses scénarios. Le plan les montre à la demande.

import type { ElementScenario, ScenarioDetail } from '../api/client'

export const ZONE_SOL = 'zone_sol'

export const RAISON_SOL =
  'Zone de sol : commune à tous les scénarios du terrain, seul son propriétaire peut la modifier.'

// Du sable clair à l'argile rouge ; la texture est aussi écrite sur le plan.
const COULEURS: Record<string, number> = {
  sableuse: 0xe3c565,
  'limono-sableuse': 0xd3a45a,
  limoneuse: 0xb98352,
  'limono-argileuse': 0x9c6247,
  argileuse: 0x7d4038,
  'argilo-calcaire': 0xcfc4b0,
}
const COULEUR_INCONNUE = 0xa5795a
export const COULEUR_CONTOUR_SOL = 0x5b3d28

export const couleurSol = (attributs: ElementScenario['attributs']): number =>
  COULEURS[String(attributs?.texture)] ?? COULEUR_INCONNUE

// Ce que dit la zone, en étiquette ; à défaut de texture, son nom.
export function etiquetteSol({ attributs, nom }: Pick<ElementScenario, 'attributs' | 'nom'>): string {
  const infiltration = attributs?.infiltration_mm_h
  return (
    [
      attributs?.texture,
      infiltration != null && `${Number(infiltration).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} mm/h`,
    ]
      .filter(Boolean)
      .join(' · ') ||
    nom ||
    'sol ?'
  )
}

// Le calque montre ou masque toutes les zones de sol ensemble, sans rien enregistrer.
export function appliquerCalqueSols(scenario: ScenarioDetail, affiche: boolean): ScenarioDetail {
  const aChanger = (e: ElementScenario) => e.type_catalogue === ZONE_SOL && e.visible !== affiche
  if (!scenario.elements.some(aChanger)) return scenario
  return { ...scenario, elements: scenario.elements.map((e) => (aChanger(e) ? { ...e, visible: affiche } : e)) }
}
