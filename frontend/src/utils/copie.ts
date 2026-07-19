import type { ElementCreate, ElementScenario } from '../api/client'
import { translater } from '../canvas/geometrieUtils'

// Décalage d'une copie collée, en unités de grille.
export const DECALAGE_COPIE = 1.5

// Propriétés d'un nouvel élément identique à `src`, mais totalement indépendant :
// pas d'id, pas de reference_externe (le backend en attribuera une seule si
// l'objet est exporté), pas de parent_id ni d'appartenance de zone (recalculée
// à la création). Géométrie décalée pour rester visible.
export function proprietesCopie(src: ElementScenario, dx: number, dy: number): ElementCreate {
  return {
    type_catalogue: src.type_catalogue,
    primitive_geometrique: src.primitive_geometrique,
    geometrie: translater(src.geometrie, dx, dy),
    nom: src.nom,
    description: src.description,
    attributs: src.attributs,
    categorie_erp: src.categorie_erp,
  }
}
