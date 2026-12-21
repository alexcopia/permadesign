import { describe, expect, it } from 'vitest'

import type { Commentaire, ElementScenario } from '../api/client'
import { etatsCommentairesParElement, organiserFils, peutSupprimerCommentaire, regrouperParElement, signatureCommentaire } from './commentaires'

describe('commentaires', () => {
  it('l’auteur ou un designer supprime ; un autre lecteur non', () => {
    expect(peutSupprimerCommentaire({ auteur_id: 7 }, 'viewer', 7)).toBe(true)
    expect(peutSupprimerCommentaire({ auteur_id: 7 }, 'viewer', 8)).toBe(false)
    expect(peutSupprimerCommentaire({ auteur_id: 7 }, 'editor', 8)).toBe(true)
    expect(peutSupprimerCommentaire({ auteur_id: 7 }, 'owner', undefined)).toBe(true)
  })

  it('signe avec le nom et la date en UTC', () => {
    expect(signatureCommentaire({ auteur_nom: 'Alice', cree_le: '2026-12-20T22:53:38Z' })).toBe(
      'Alice · 20/12/2026 22:53 UTC',
    )
  })

  it('classe par élément : scénario, éléments (alphabétique), supprimés', () => {
    const c = (id: number, element_id: number | null) => ({ id, element_id }) as Commentaire
    const e = (id: number, nom: string) => ({ id, nom, type_catalogue: 'mare' }) as ElementScenario
    const groupes = regrouperParElement(
      [c(1, 2), c(2, null), c(3, 1), c(4, 99), c(5, 2)],
      [e(1, 'Verger'), e(2, 'Mare')],
    )
    expect(groupes.map((g) => [g.libelle, g.commentaires.map((x) => x.id)])).toEqual([
      ['Scénario (général)', [2]],
      ['Mare', [1, 5]],
      ['Verger', [3]],
      ['Éléments supprimés', [4]],
    ])
  })

  it('organise les fils : origine puis réponses, par ordre chronologique', () => {
    const c = (id: number, parent_id: number | null = null) => ({ id, parent_id }) as Commentaire
    const fils = organiserFils([c(4, 1), c(1), c(3), c(2, 1), c(5, 3)])
    expect(fils.map((f) => [f.racine.id, f.reponses.map((r) => r.id)])).toEqual([
      [1, [2, 4]],
      [3, [5]],
    ])
  })

  it("état de l'icône : non lu, et traité seulement si tous les fils le sont", () => {
    const c = (id: number, element_id: number, o: Partial<Commentaire> = {}) =>
      ({ id, element_id, parent_id: null, lu: true, traite: false, ...o }) as Commentaire
    const etats = etatsCommentairesParElement([
      c(1, 10, { traite: true }),
      c(2, 10, { parent_id: 1, lu: false }), // réponse non lue dans un fil traité
      c(3, 20, { traite: true }),
      c(4, 20), // second fil ouvert
      c(5, 30),
    ])
    expect(Object.fromEntries(etats)).toEqual({
      10: { nonLu: true, traite: true },
      20: { nonLu: false, traite: false },
      30: { nonLu: false, traite: false },
    })
  })
})
