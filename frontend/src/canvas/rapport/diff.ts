// Diff variante ↔ scénario principal, calculé côté client via origine_id
// (posé à la duplication). Sert à annoter le rapport ODT.

import type { ElementScenario, ScenarioDetail } from '../../api/client'

export type StatutDiff = 'ajoute' | 'modifie' | 'inchange' | 'supprime'

export interface DiffScenario {
  // Statut de chaque élément de la variante (clé = id d'élément de la variante).
  statut: Map<number, StatutDiff>
  // Éléments du principal absents de la variante (supprimés dans la variante).
  supprimes: ElementScenario[]
}

// Texte d'annotation par élément (concaténé si plusieurs annotations).
export function annotationsParElement(scenario: ScenarioDetail): Map<number, string> {
  const m = new Map<number, string>()
  for (const a of scenario.annotations) {
    if (a.element_id == null) continue
    const prec = m.get(a.element_id)
    m.set(a.element_id, prec ? `${prec}\n${a.texte}` : a.texte)
  }
  return m
}

function memeContenu(
  a: ElementScenario,
  b: ElementScenario,
  annoA: string | undefined,
  annoB: string | undefined,
): boolean {
  return (
    a.nom === b.nom &&
    a.categorie_erp === b.categorie_erp &&
    JSON.stringify(a.geometrie) === JSON.stringify(b.geometrie) &&
    JSON.stringify(a.attributs ?? {}) === JSON.stringify(b.attributs ?? {}) &&
    a.couleur === b.couleur &&
    a.texture === b.texture &&
    a.texture_secondaire === b.texture_secondaire &&
    a.couleur_secondaire === b.couleur_secondaire &&
    (annoA ?? '') === (annoB ?? '')
  )
}

export function calculerDiff(principal: ScenarioDetail, variante: ScenarioDetail): DiffScenario {
  const principalParId = new Map(principal.elements.map((e) => [e.id, e]))
  const annoPrincipal = annotationsParElement(principal)
  const annoVariante = annotationsParElement(variante)
  const statut = new Map<number, StatutDiff>()
  const originesReferencees = new Set<number>()

  for (const e of variante.elements) {
    // Apparié soit par identité (élément CMP partagé, même id dans les deux
    // scénarios), soit par lien de duplication (origine_id).
    const origine =
      principalParId.get(e.id) ??
      (e.origine_id != null ? principalParId.get(e.origine_id) : undefined)
    if (origine) {
      originesReferencees.add(origine.id)
      // Un changement d'annotation compte aussi comme une modification.
      const identique = memeContenu(e, origine, annoVariante.get(e.id), annoPrincipal.get(origine.id))
      statut.set(e.id, identique ? 'inchange' : 'modifie')
    } else {
      statut.set(e.id, 'ajoute')
    }
  }

  const supprimes = principal.elements.filter((p) => !originesReferencees.has(p.id))
  return { statut, supprimes }
}
