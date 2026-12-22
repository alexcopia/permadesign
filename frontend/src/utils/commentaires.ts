import type { Commentaire, ElementScenario } from '../api/client'
import { reperesBaissiere } from './baissieres'

// Commentaires des lecteurs à l'intention des designers (pas de la conception,
// à la différence des annotations). Les designers (rôle éditeur ou
// propriétaire, sans le stylo) les marquent traités ; l'auteur ou un designer
// les supprime.
export const estDesigner = (monRole: string) => monRole === 'owner' || monRole === 'editor'

export function peutSupprimerCommentaire(
  commentaire: Pick<Commentaire, 'auteur_id'>,
  monRole: string,
  moiId: number | undefined,
): boolean {
  return estDesigner(monRole) || (moiId != null && commentaire.auteur_id === moiId)
}

// « Alice · 20/12/2026 22:53 UTC » (date de création, en UTC).
export function signatureCommentaire(commentaire: Pick<Commentaire, 'auteur_nom' | 'cree_le'>): string {
  const date = new Date(commentaire.cree_le)
  if (Number.isNaN(date.getTime())) return commentaire.auteur_nom
  const quand = date.toLocaleString('fr-FR', { timeZone: 'UTC', dateStyle: 'short', timeStyle: 'short' })
  return `${commentaire.auteur_nom} · ${quand} UTC`
}

// Nom lisible d'un élément (nom propre, sinon son type).
export function libelleElement(element: Pick<ElementScenario, 'nom' | 'type_catalogue'> & Partial<Pick<ElementScenario, 'attributs'>>): string {
  const nom = element.nom || reperesBaissiere(element)?.bs
  if (nom) return nom
  const t = element.type_catalogue.replace(/_/g, ' ')
  return t.charAt(0).toUpperCase() + t.slice(1)
}

export interface GroupeCommentaires {
  cle: string
  libelle: string
  element: ElementScenario | null
  commentaires: Commentaire[]
}

// Classement par élément : le scénario (commentaires généraux) d'abord, puis
// les éléments par ordre alphabétique, puis les éléments supprimés depuis.
export function regrouperParElement(
  commentaires: Commentaire[],
  elements: ElementScenario[],
): GroupeCommentaires[] {
  const parId = new Map(elements.map((e) => [e.id, e]))
  const groupes = new Map<string, GroupeCommentaires>()
  for (const c of commentaires) {
    const element = c.element_id != null ? (parId.get(c.element_id) ?? null) : null
    const cle = c.element_id == null ? 'scenario' : element ? `e${element.id}` : 'supprimes'
    if (!groupes.has(cle)) {
      groupes.set(cle, {
        cle,
        libelle: cle === 'scenario' ? 'Scénario (général)' : element ? libelleElement(element) : 'Éléments supprimés',
        element,
        commentaires: [],
      })
    }
    groupes.get(cle)!.commentaires.push(c)
  }
  const rang = (g: GroupeCommentaires) => (g.cle === 'scenario' ? 0 : g.cle === 'supprimes' ? 2 : 1)
  return [...groupes.values()].sort((a, b) => rang(a) - rang(b) || a.libelle.localeCompare(b.libelle, 'fr'))
}

// Fils de discussion (un niveau, comme sur les réseaux sociaux) : chaque
// commentaire d'origine et ses réponses, par ordre chronologique.
export interface FilCommentaires {
  racine: Commentaire
  reponses: Commentaire[]
}

export function organiserFils(commentaires: Commentaire[]): FilCommentaires[] {
  const tries = [...commentaires].sort((a, b) => a.id - b.id)
  const fils = new Map<number, FilCommentaires>()
  for (const c of tries) if (c.parent_id == null) fils.set(c.id, { racine: c, reponses: [] })
  for (const c of tries) if (c.parent_id != null) fils.get(c.parent_id)?.reponses.push(c)
  return [...fils.values()]
}

// État de l'icône d'un élément commenté : non lus (couleur, point rouge) et
// fils tous traités (coche) ou encore ouverts (lignes). Une réponse suit
// l'état « traité » de son fil.
export interface EtatCommentairesElement {
  nonLu: boolean
  traite: boolean
}

export function etatsCommentairesParElement(commentaires: Commentaire[]): Map<number, EtatCommentairesElement> {
  const parId = new Map(commentaires.map((c) => [c.id, c]))
  const etats = new Map<number, EtatCommentairesElement>()
  for (const c of commentaires) {
    if (c.element_id == null) continue
    const racine = c.parent_id != null ? (parId.get(c.parent_id) ?? c) : c
    const e = etats.get(c.element_id) ?? { nonLu: false, traite: true }
    etats.set(c.element_id, { nonLu: e.nonLu || !c.lu, traite: e.traite && racine.traite })
  }
  return etats
}
