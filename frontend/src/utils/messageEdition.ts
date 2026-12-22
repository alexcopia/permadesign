// Pourquoi l'édition est limitée, et comment y remédier (fiche Élément, menu
// contextuel). Deux conditions distinctes : modifier un élément (champs,
// texture, perspectives, suppression…) demande seulement le stylo ; le placer ou
// le remodeler sur le plan, à la souris, demande en plus la vue esquisse et un
// zoom suffisant (grille visible).

import { RAISON_SOL } from './sols'

export interface ContextePlan {
  vueTerrain: boolean
  // Zoom trop éloigné pour éditer sur le plan (canvas 2D seulement).
  tropLoin: boolean
  // Une zone se remodèle à toute distance, mais ne se déplace que de près.
  zone?: boolean
}

export interface ContexteEdition extends ContextePlan {
  versionConsultee: boolean
  // Tient le stylo (droits d'édition + verrou).
  enDesign: boolean
  // A le droit de demander le stylo.
  peutDemander: boolean
  estProprietaire: boolean
  // Zone de sol, sur le terrain de quelqu'un d'autre.
  solProtege?: boolean
  // Nom de l'utilisateur qui tient le stylo, s'il y en a un autre.
  editeurActif: string | null
}

// Ce qui empêche toute modification (null : l'utilisateur tient le stylo).
export function raisonLecture(c: ContexteEdition): string | null {
  if (c.versionConsultee) return 'Version consultée : lecture seule.'
  if (c.enDesign) return null
  if (!c.peutDemander) return 'Lecture seule : vous n’avez pas les droits d’édition sur ce scénario.'
  if (c.editeurActif === null) {
    return 'Lecture seule : passez en mode édition (bouton « Éditer ») pour modifier l’élément.'
  }
  return c.estProprietaire
    ? `Lecture seule : ${c.editeurActif} édite ce scénario. Reprenez la main (bouton « Préempter ») pour modifier l’élément.`
    : `Lecture seule : ${c.editeurActif} édite ce scénario. Attendez la fin de son édition pour modifier l’élément.`
}

// Ce qui empêche une action à la souris sur le plan, en tenant le stylo.
export function raisonPlan(c: ContextePlan, action: string): string | null {
  if (c.vueTerrain) return `Repassez en vue « esquisse » pour ${action}.`
  if (c.tropLoin) return `Zoomez pour ${action}.`
  return null
}

// Bulle affichée quand on tente de déplacer un élément de trop loin. Null si la
// distance n'est pas ce qui bloque (pas de stylo, vue terrain) : zoomer n'y
// changerait rien.
export function refusDeplacement(c: ContextePlan & { enDesign: boolean }): string | null {
  return c.enDesign && !c.vueTerrain && c.tropLoin ? 'Déplacement impossible à cette distance' : null
}

export function messageEditionElement(c: ContexteEdition): string | null {
  const lecture = raisonLecture(c)
  if (lecture) return c.versionConsultee ? lecture : `${lecture} Vous pouvez le commenter.`
  if (c.solProtege) return RAISON_SOL
  const deplacementSeul = c.zone && !c.vueTerrain
  const plan = raisonPlan(c, deplacementSeul ? 'déplacer la zone sur le plan' : 'déplacer ou remodeler l’élément sur le plan')
  return plan && `Champs modifiables. ${plan}`
}
