// Échanges entre les lieux d'un territoire (spec 15.4) : chaque terrain, commun ou pôle
// expose ses surplus et ses besoins (attribut `connecteurs`), que des flux relient.
// Quantités ramenées à l'année. Fonctions pures.

import type { ElementScenario, FluxCreate, FluxScenario, TypeFlux } from '../api/client'
import { pointReference } from '../canvas/geometrieUtils'
import { pointDansPolygone } from '../canvas/hitTest'
import type { Point2D } from '../canvas/projection'

type Periode = NonNullable<FluxScenario['frequence_periode']>
// Miroir de `Connecteur` (backend/app/schemas/element.py) : l'attribut est libre pour l'API.
export interface Connecteur {
  ressource: string // type de flux, ou intitulé libre
  sens: 'surplus' | 'besoin'
  quantite?: number | null
  unite?: string | null
  periode?: Periode
}

const PAR_AN: Record<Periode, number> = { jour: 365, semaine: 52, mois: 12, saison: 4, an: 1 }

export const connecteurs = (e: Pick<ElementScenario, 'attributs'>): Connecteur[] =>
  Array.isArray(e.attributs?.connecteurs) ? (e.attributs.connecteurs as Connecteur[]) : []

const annuel = (c: Connecteur): number | null => (c.quantite == null ? null : c.quantite * PAR_AN[c.periode ?? 'an'])

// Sans fréquence, la quantité vaut pour l'année.
export function fluxAnnuel(f: FluxScenario): number | null {
  if (f.quantite_valeur == null) return null
  return f.quantite_valeur * (f.frequence_valeur ?? 1) * PAR_AN[f.frequence_periode ?? 'an']
}

export const ressourceDuFlux = (f: Pick<FluxScenario, 'type_flux_id' | 'type_flux_libre'>): string =>
  f.type_flux_id ?? f.type_flux_libre ?? ''

export const libelleRessource = (ressource: string, types: TypeFlux[] | undefined): string =>
  types?.find((t) => t.slug === ressource)?.libelle ?? ressource

// Le flux d'un lieu supprimé ou retiré est gardé, pour le retrouver si on le restaure ;
// d'ici là, il n'échange rien.
export function fluxEtablis(elements: ElementScenario[], flux: FluxScenario[]): FluxScenario[] {
  const ids = new Set(elements.map((e) => e.id))
  return flux.filter((f) => ids.has(f.source_id) && ids.has(f.destination_id))
}

// --- Bilan ----------------------------------------------------------------------------------

export interface Poste {
  elementId: number
  prevu: number | null // par an ; null : non chiffré
  echange: number // déjà relié par des flux chiffrés
}

export interface BilanRessource {
  ressource: string
  unite: string | null
  surplus: Poste[]
  besoins: Poste[]
  totalSurplus: number
  totalBesoins: number
  echange: number
  // Besoins qu'aucun flux ne couvre encore.
  manque: number
  // Flux dont la quantité manque, ou dont l'unité n'est pas celle des connecteurs.
  fluxNonComptes: number
}

const somme = (postes: Poste[]) => postes.reduce((s, p) => s + (p.prevu ?? 0), 0)

// Une ligne par ressource et par unité : des m³ ne s'ajoutent pas à des tonnes.
export function bilanEchanges(elements: ElementScenario[], flux: FluxScenario[]): BilanRessource[] {
  const lignes = new Map<string, BilanRessource>()
  for (const e of elements) {
    for (const c of connecteurs(e)) {
      const cle = `${c.ressource}|${c.unite ?? ''}`
      const ligne = lignes.get(cle) ?? {
        ressource: c.ressource, unite: c.unite ?? null, surplus: [], besoins: [],
        totalSurplus: 0, totalBesoins: 0, echange: 0, manque: 0, fluxNonComptes: 0,
      }
      lignes.set(cle, ligne)
      const postes = c.sens === 'surplus' ? ligne.surplus : ligne.besoins
      const poste = postes.find((p) => p.elementId === e.id)
      const prevu = annuel(c)
      if (poste) poste.prevu = prevu == null ? poste.prevu : (poste.prevu ?? 0) + prevu
      else postes.push({ elementId: e.id, prevu, echange: 0 })
    }
  }
  for (const f of fluxEtablis(elements, flux)) {
    const ressource = ressourceDuFlux(f)
    const quantite = fluxAnnuel(f)
    const ligne = lignes.get(`${ressource}|${f.quantite_unite ?? ''}`)
    if (!ligne || quantite == null) {
      for (const l of lignes.values()) if (l.ressource === ressource) l.fluxNonComptes += 1
      continue
    }
    ligne.echange += quantite
    const source = ligne.surplus.find((p) => p.elementId === f.source_id)
    const destination = ligne.besoins.find((p) => p.elementId === f.destination_id)
    if (source) source.echange += quantite
    if (destination) destination.echange += quantite
  }
  for (const l of lignes.values()) {
    l.totalSurplus = somme(l.surplus)
    l.totalBesoins = somme(l.besoins)
    l.manque = l.besoins.reduce((s, p) => s + Math.max(0, (p.prevu ?? 0) - p.echange), 0)
  }
  return [...lignes.values()].sort((a, b) => a.ressource.localeCompare(b.ressource, 'fr'))
}

// --- Rapprochements proposés ------------------------------------------------------------------

export interface Rapprochement {
  ressource: string
  unite: string | null
  sourceId: number
  destinationId: number
  quantite: number | null // par an
}

const reste = (p: Poste) => (p.prevu == null ? null : Math.max(0, p.prevu - p.echange))

// Surplus et besoins d'une même ressource encore à relier, du plus proche au plus
// lointain. Un seul flux par couple de lieux : celui qui existe se modifie.
export function rapprochements(
  bilan: BilanRessource[],
  elements: ElementScenario[],
  flux: FluxScenario[],
): Rapprochement[] {
  const parId = new Map(elements.map((e) => [e.id, e]))
  const relies = new Set(flux.map((f) => `${ressourceDuFlux(f)}|${f.source_id}|${f.destination_id}`))
  const distance = (a: number, b: number) => {
    const [p, q] = [parId.get(a), parId.get(b)].map((e) => e && pointReference(e.geometrie))
    return p && q ? Math.hypot(p.x - q.x, p.y - q.y) : Infinity
  }
  return bilan
    .flatMap(({ ressource, unite, surplus, besoins }) =>
      surplus.flatMap((s) =>
        besoins.flatMap((b): Rapprochement[] => {
          const [cede, manque] = [reste(s), reste(b)]
          if (s.elementId === b.elementId || cede === 0 || manque === 0) return []
          if (relies.has(`${ressource}|${s.elementId}|${b.elementId}`)) return []
          const quantite = cede == null || manque == null ? (cede ?? manque) : Math.min(cede, manque)
          return [{ ressource, unite, sourceId: s.elementId, destinationId: b.elementId, quantite }]
        }),
      ),
    )
    .sort((a, b) => distance(a.sourceId, a.destinationId) - distance(b.sourceId, b.destinationId))
}

export const fluxPropose = (r: Rapprochement, types: TypeFlux[] | undefined): FluxCreate => ({
  ...(types?.some((t) => t.slug === r.ressource) ? { type_flux_id: r.ressource } : { type_flux_libre: r.ressource }),
  source_id: r.sourceId,
  destination_id: r.destinationId,
  quantite_valeur: r.quantite,
  quantite_unite: r.unite,
  frequence_valeur: 1,
  frequence_periode: 'an',
})

// --- Flèches pondérées --------------------------------------------------------------------------

const COULEURS: Record<string, number> = {
  eau: 0x2f7fb5,
  fumier: 0x7a4e2a,
  broyat: 0xb5803a,
  digestat: 0x6d6a1f,
  dechets_organiques: 0x8f4a78,
  surplus_recolte: 0xc8562a,
  fourrage: 0xc09a1c,
  bois: 0x8f6f5a,
  plants: 0x4f8f3f,
  energie: 0xd0a000,
  entraide: 0x5b5fa8,
}
const COULEUR_AUTRE = 0x55677a
export const couleurRessource = (ressource: string): number => COULEURS[ressource] ?? COULEUR_AUTRE

const EPAISSEUR_MIN = 2.5
const EPAISSEUR_MAX = 11

// Épaisseur (px) de chaque flux chiffré, relative au plus gros de la même unité : les
// tonnes et les m³ ne se comparent pas. Absent de la table : quantité non dite.
export function epaisseursFlux(flux: FluxScenario[]): Map<number, number> {
  const maxima = new Map<string, number>()
  const quantites = flux.flatMap((f) => {
    const q = fluxAnnuel(f)
    if (q == null || q <= 0) return []
    const unite = f.quantite_unite ?? ''
    maxima.set(unite, Math.max(maxima.get(unite) ?? 0, q))
    return [{ id: f.id, q, unite }]
  })
  return new Map(
    quantites.map(({ id, q, unite }) => [
      id,
      EPAISSEUR_MIN + (EPAISSEUR_MAX - EPAISSEUR_MIN) * Math.sqrt(q / maxima.get(unite)!),
    ]),
  )
}

const POINTS_ARC = 32
const COURBURE = 0.14

// Rang de chaque flux parmi ceux de même source et même destination : ils s'écartent.
export function rangsFlux(flux: FluxScenario[]): Map<number, number> {
  const comptes = new Map<string, number>()
  return new Map(
    flux.map((f) => {
      const cle = `${f.source_id}>${f.destination_id}`
      const rang = comptes.get(cle) ?? 0
      comptes.set(cle, rang + 1)
      return [f.id, rang]
    }),
  )
}

const dedans = (p: Point2D, { geometrie: g }: Pick<ElementScenario, 'geometrie'>) =>
  g.type === 'polygone' && pointDansPolygone(p, g.points)

// Tracé d'un échange (grille) : un arc de lieu à lieu, qui part et arrive à leur bord.
// L'aller et le retour bombent chacun de leur côté.
export function traceEchange(
  source: Pick<ElementScenario, 'geometrie'>,
  destination: Pick<ElementScenario, 'geometrie'>,
  rang = 0,
): Point2D[] {
  const [a, b] = [pointReference(source.geometrie), pointReference(destination.geometrie)]
  const fleche = COURBURE * (1 + rang)
  const sommet = { x: (a.x + b.x) / 2 - (b.y - a.y) * fleche, y: (a.y + b.y) / 2 + (b.x - a.x) * fleche }
  const arc = Array.from({ length: POINTS_ARC + 1 }, (_, i) => {
    const t = i / POINTS_ARC
    const [u, v, w] = [(1 - t) ** 2, 2 * t * (1 - t), t ** 2]
    return { x: u * a.x + v * sommet.x + w * b.x, y: u * a.y + v * sommet.y + w * b.y }
  })
  const dehors = arc.filter((p) => !dedans(p, source) && !dedans(p, destination))
  return dehors.length >= 3 ? dehors : arc
}

export const formaterQuantite = (quantite: number, unite: string | null | undefined): string =>
  `${quantite.toLocaleString('fr-FR', { maximumFractionDigits: quantite < 10 ? 1 : 0 })}${unite ? ` ${unite}` : ''}/an`

export function etiquetteFlux(f: FluxScenario, types: TypeFlux[] | undefined): string {
  const q = fluxAnnuel(f)
  const nom = libelleRessource(ressourceDuFlux(f), types)
  return q == null ? nom : `${nom} · ${formaterQuantite(q, f.quantite_unite)}`
}
