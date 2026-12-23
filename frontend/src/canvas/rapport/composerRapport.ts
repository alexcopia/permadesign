// Composition de l'arbre de document du rapport ODT (côté client) : pour chaque
// scénario, l'image du design complet puis une section par perspective (image
// filtrée + éléments et leurs propriétés). Les variantes suivent le principal,
// avec l'indication des différences (ajouté / modifié / supprimé) par section.

import type {
  Catalogue,
  ElementScenario,
  FluxScenario,
  Notation,
  RapportConfig,
  ScenarioDetail,
  Terrain,
  TypeCatalogue,
  TypeFlux,
} from '../../api/client'
import { analysePerspectives } from '../../state/perspectives'
import { perspectivesTerritoire } from '../../state/perspectivesTerritoire'
import { connecteurs, formaterQuantite, libelleRessource } from '../../utils/echanges'
import { estTerritoire } from '../../utils/territoire'
import { annotationsParElement, calculerDiff, type DiffScenario, type StatutDiff } from './diff'
import { rendreFleurNotation } from './fleurNotation'
import { pointsCadrageScenario, rendreContourTerrain, rendreVue } from './renduHorsEcran'
import { nomAffiche, reperesBaissiere } from '../../utils/baissieres'

export interface BlocRapport {
  type: 'titre' | 'paragraphe' | 'liste' | 'image' | 'saut_page' | 'sommaire'
  niveau?: number
  saut_avant?: boolean
  texte?: string
  items?: string[]
  data?: string
  legende?: string
  largeur_cm?: number
}

// Les 12 ombelles de la notation permacole (spec 12.17).
const OMBELLES: { cle: string; libelle: string }[] = [
  { cle: 'biosource', libelle: 'Biosourcé' },
  { cle: 'climat', libelle: 'Climat' },
  { cle: 'localite', libelle: 'Localité' },
  { cle: 'biodiversite', libelle: 'Biodiversité' },
  { cle: 'sante_environnementale', libelle: 'Santé environnementale' },
  { cle: 'autosuffisance_alimentaire', libelle: 'Autosuffisance alimentaire' },
  { cle: 'autonomie_energetique', libelle: 'Autonomie énergétique' },
  { cle: 'autonomie_eau', libelle: 'Autonomie en eau' },
  { cle: 'autonomie_technologique', libelle: 'Autonomie technologique' },
  { cle: 'social', libelle: 'Social' },
  { cle: 'competences', libelle: 'Compétences' },
  { cle: 'permacircularite', libelle: 'Permacircularité' },
]

export interface RapportPayload {
  titre: string
  nom_fichier: string
  entete?: string
  pied_de_page?: string
  blocs: BlocRapport[]
}

interface ChampAttribut {
  cle: string
  type?: string
  libelle?: string
  unite?: string
  masque?: boolean
}

const titre = (niveau: number, texte: string, saut = false): BlocRapport => ({
  type: 'titre',
  niveau,
  texte,
  saut_avant: saut,
})
const paragraphe = (texte: string): BlocRapport => ({ type: 'paragraphe', texte })
const liste = (items: string[]): BlocRapport => ({ type: 'liste', items })
const image = (data: string, legende: string, largeur = 16): BlocRapport => ({
  type: 'image',
  data,
  legende,
  largeur_cm: largeur,
})

const MARQUEUR: Record<StatutDiff, string> = {
  ajoute: ' [ajouté]',
  modifie: ' [modifié]',
  inchange: '',
  supprime: ' [supprimé]',
}

interface SectionPersp {
  cle: string
  titre: string
  elements: ElementScenario[]
  flux: FluxScenario[]
}

function sectionsParDefaut(scenario: ScenarioDetail, catalogue: Catalogue, territoire: boolean): SectionPersp[] {
  if (territoire) {
    return [
      ...perspectivesTerritoire(scenario, catalogue)
        .filter((p) => p.elements.length > 0)
        .map(({ cle, titre: intitule, elements }) => ({ cle, titre: intitule, elements, flux: [] })),
      { cle: 'flux', titre: 'Échanges', elements: [], flux: scenario.flux },
    ]
  }
  const a = analysePerspectives(scenario, catalogue)
  return [
    { cle: 'guildes', titre: 'Guildes', elements: a.guildes, flux: [] },
    { cle: 'infrastructures', titre: 'Infrastructures', elements: a.infrastructures, flux: [] },
    {
      cle: 'zones',
      titre: 'Zones',
      elements: [...a.zonesPermacoles, ...a.zonesFonctionnelles],
      flux: [],
    },
    { cle: 'flux', titre: 'Flux', elements: [], flux: scenario.flux },
    { cle: 'topologie', titre: 'Topologie', elements: a.topologie, flux: [] },
  ]
}

function sectionsScenario(scenario: ScenarioDetail, catalogue: Catalogue, territoire: boolean): SectionPersp[] {
  const parId = new Map(scenario.elements.map((e) => [e.id, e]))
  const sections = sectionsParDefaut(scenario, catalogue, territoire)
  for (const p of scenario.perspectives) {
    sections.push({
      cle: `perso-${p.id}`,
      titre: p.nom,
      elements: p.element_ids
        .map((id) => parId.get(id))
        .filter((e): e is ElementScenario => e != null),
      flux: [],
    })
  }
  return sections
}

function libelleElement(e: ElementScenario, catalogue: Catalogue): string {
  const type = catalogue.types.find((t) => t.slug === e.type_catalogue)
  return nomAffiche(e, type?.libelle)
}

function proprietesElement(
  e: ElementScenario,
  type: TypeCatalogue | undefined,
  typesFlux: TypeFlux[] | undefined,
): string[] {
  const lignes = [`Type : ${type?.libelle ?? e.type_catalogue}`]
  const reperes = reperesBaissiere(e)
  if (reperes) lignes.push(`Repères : ${reperes.bs}, point clé ${reperes.kp}, extrémités ${reperes.klA} (A) et ${reperes.klB} (B)`)
  const champs = (type?.schema_attributs ?? []) as unknown as ChampAttribut[]
  for (const champ of champs) {
    if (champ.masque || champ.type === 'connecteurs') continue
    const valeur = e.attributs?.[champ.cle]
    if (valeur === undefined || valeur === null || valeur === '') continue
    const affiche = typeof valeur === 'boolean' ? (valeur ? 'oui' : 'non') : String(valeur)
    lignes.push(`${champ.libelle ?? champ.cle} : ${affiche}${champ.unite ? ` ${champ.unite}` : ''}`)
  }
  for (const c of connecteurs(e)) {
    const annuelle = c.quantite != null && (c.periode ?? 'an') === 'an'
    const quantite =
      c.quantite == null
        ? 'non chiffré'
        : annuelle
          ? formaterQuantite(c.quantite, c.unite)
          : `${c.quantite.toLocaleString('fr-FR')} ${c.unite ?? ''}/${c.periode}`
    lignes.push(`${c.sens === 'surplus' ? 'Surplus' : 'Besoin'} : ${libelleRessource(c.ressource, typesFlux)}, ${quantite}`)
  }
  return lignes
}

function libelleFlux(f: FluxScenario, typesFlux: TypeFlux[] | undefined): string {
  return (
    f.type_flux_libre ||
    typesFlux?.find((t) => t.slug === f.type_flux_id)?.libelle ||
    f.type_flux_id ||
    'flux'
  )
}

async function blocsNotation(notation: Notation | null): Promise<BlocRapport[]> {
  const entete = titre(2, 'Notation permacole')
  if (!notation) {
    return [
      entete,
      paragraphe(
        'Notation permacole non encore réalisée pour ce scénario (fonctionnalité disponible dans l’application, notation à générer).',
      ),
    ]
  }
  const notes = notation.notes as Record<string, { note?: string }>
  return [
    entete,
    paragraphe(`Modèle « ${notation.modele} » (v${notation.version}).`),
    image(await rendreFleurNotation(notation), 'Fleur de l’habitat permacole', 9),
    liste(OMBELLES.map((o) => `${o.libelle} : ${notes[o.cle]?.note ?? '—'}`)),
  ]
}

async function blocsScenario(
  scenario: ScenarioDetail,
  catalogue: Catalogue,
  contour: [number, number][] | null,
  rotationDeg: number,
  tailleCelluleM: number,
  typesFlux: TypeFlux[] | undefined,
  notation: Notation | null,
  config: RapportConfig | null,
  territoire: boolean,
  contexte: { estVariante: boolean; principal?: ScenarioDetail; diff?: DiffScenario },
): Promise<BlocRapport[]> {
  const blocs: BlocRapport[] = []
  const parId = new Map(scenario.elements.map((e) => [e.id, e]))
  const nomPrincipal = (id: number) => parId.get(id)?.nom ?? `#${id}`
  const pointsCadrage = pointsCadrageScenario(scenario.elements, contour)
  const statut = (id: number): StatutDiff =>
    contexte.diff?.statut.get(id) ?? (contexte.estVariante ? 'ajoute' : 'inchange')

  // Chaque scénario commence sur une nouvelle page.
  blocs.push(
    titre(1, scenario.nom + (contexte.estVariante ? ' — variante' : ' — scénario principal'), true),
  )

  // Résumé des différences pour une variante.
  if (contexte.estVariante && contexte.diff) {
    const modifies = [...contexte.diff.statut.entries()].filter(([, s]) => s === 'modifie').length
    const ajoutes = [...contexte.diff.statut.entries()].filter(([, s]) => s === 'ajoute').length
    const supprimes = contexte.diff.supprimes.length
    blocs.push(
      paragraphe(
        `Différences avec le scénario principal : ${ajoutes} ajouté(s), ${modifies} modifié(s), ${supprimes} supprimé(s).`,
      ),
    )
  }

  // Préambule du scénario, même page que le titre. Un territoire n'est pas noté.
  if (!territoire) blocs.push(...(await blocsNotation(notation)))

  // Statut « différent » (ajouté ou modifié) pour le filtrage des variantes.
  const estDifferent = (id: number) => statut(id) === 'ajoute' || statut(id) === 'modifie'

  // Annotations liées aux éléments : présentées dans les propriétés de chaque
  // élément (pas de section dédiée), et diffées sur les variantes.
  const annoScenario = annotationsParElement(scenario)
  const annoPrincipal = contexte.principal ? annotationsParElement(contexte.principal) : null
  const principalParId = contexte.principal
    ? new Map(contexte.principal.elements.map((e) => [e.id, e]))
    : null
  const idOrigine = (e: ElementScenario): number | null => {
    if (!principalParId) return null
    if (principalParId.has(e.id)) return e.id
    if (e.origine_id != null && principalParId.has(e.origine_id)) return e.origine_id
    return null
  }
  const ligneAnnotation = (e: ElementScenario): string | null => {
    const nettoyer = (t: string) => t.replace(/\s+/g, ' ').trim()
    const texte = annoScenario.get(e.id)
    if (!contexte.estVariante) return texte ? `Annotation : ${nettoyer(texte)}` : null
    const oid = idOrigine(e)
    const textePrinc = oid != null ? annoPrincipal?.get(oid) : undefined
    if (texte && !textePrinc) return `Annotation [ajoutée] : ${nettoyer(texte)}`
    if (texte && textePrinc !== texte) return `Annotation [modifiée] : ${nettoyer(texte)}`
    if (texte) return `Annotation : ${nettoyer(texte)}`
    if (!texte && textePrinc) return 'Annotation [supprimée]'
    return null
  }

  // Vue à dessiner pour une section : sur une variante, on ne garde que les
  // éléments différents et les flux qui touchent une différence ; on ajoute
  // toujours les éléments d'ancrage des flux (source/destination) en contexte.
  const vueSection = (elements: ElementScenario[], flux: FluxScenario[]) => {
    let els = elements
    let fx = flux
    if (contexte.estVariante) {
      els = els.filter((e) => estDifferent(e.id))
      fx = fx.filter((f) => estDifferent(f.source_id) || estDifferent(f.destination_id))
    }
    const ancres: ElementScenario[] = []
    for (const f of fx) {
      const s = parId.get(f.source_id)
      const d = parId.get(f.destination_id)
      if (s) ancres.push(s)
      if (d) ancres.push(d)
    }
    const vus = new Map<number, ElementScenario>()
    for (const e of [...els, ...ancres]) vus.set(e.id, e)
    return { aDessiner: [...vus.values()], flux: fx }
  }

  const dessinerImage = async (vue: ReturnType<typeof vueSection>, legende: string) => {
    const url = await rendreVue({
      aDessiner: vue.aDessiner,
      flux: vue.flux,
      elementsParId: parId,
      catalogue,
      pointsCadrage,
      rotationDeg,
      tailleCelluleM,
      territoire,
    })
    blocs.push(image(url, legende))
  }

  // 1. Vue d'ensemble : image du design complet (sans annotation), sur sa page.
  blocs.push(titre(2, 'Vue d’ensemble', true))
  await dessinerImage(vueSection(scenario.elements, scenario.flux), 'Design complet')

  // 2. Une section par perspective.
  const sections = sectionsScenario(scenario, catalogue, territoire)
  const sectionsPrincipal = contexte.principal
    ? new Map(sectionsScenario(contexte.principal, catalogue, territoire).map((s) => [s.cle, s]))
    : null

  // Éléments supprimés dans la variante qui relevaient de cette perspective.
  const supprimesDeSection = (section: SectionPersp): ElementScenario[] => {
    if (!contexte.estVariante || !contexte.diff || !sectionsPrincipal) return []
    const sectionPrincipal = sectionsPrincipal.get(section.cle)
    const idsVariante = new Set(section.elements.map((e) => e.id))
    return (sectionPrincipal?.elements ?? []).filter(
      (p) => contexte.diff!.supprimes.some((s) => s.id === p.id) && !idsVariante.has(p.id),
    )
  }

  for (const section of sections) {
    const estFlux = section.cle === 'flux'
    const vue = vueSection(section.elements, section.flux)
    const elementsListe = contexte.estVariante
      ? section.elements.filter((e) => estDifferent(e.id))
      : section.elements
    const supprimesIci = supprimesDeSection(section)

    // Comparaison de variante : on omet une section sans aucun changement.
    if (contexte.estVariante) {
      const vide = estFlux
        ? vue.flux.length === 0
        : elementsListe.length === 0 && supprimesIci.length === 0
      if (vide) continue
    }

    blocs.push(titre(2, section.titre, true))
    // Présentation de la perspective (texte paramétrable), le cas échéant.
    const presentation = config?.perspectives?.[section.titre]
    if (presentation) blocs.push(paragraphe(presentation))
    await dessinerImage(vue, section.titre)

    if (estFlux) {
      for (const f of vue.flux) {
        blocs.push(titre(3, libelleFlux(f, typesFlux)))
        const details = [`${nomPrincipal(f.source_id)} → ${nomPrincipal(f.destination_id)}`]
        if (f.quantite_valeur != null)
          details.push(`Quantité : ${f.quantite_valeur} ${f.quantite_unite ?? ''}`.trim())
        blocs.push(liste(details))
      }
      continue
    }

    for (const e of elementsListe) {
      const type = catalogue.types.find((t) => t.slug === e.type_catalogue)
      blocs.push(titre(3, libelleElement(e, catalogue) + MARQUEUR[statut(e.id)]))
      const props = proprietesElement(e, type, typesFlux)
      const anno = ligneAnnotation(e)
      if (anno) props.push(anno)
      blocs.push(liste(props))
    }
    for (const p of supprimesIci) {
      blocs.push(titre(3, libelleElement(p, catalogue) + MARQUEUR.supprime))
    }
  }

  return blocs
}

function formatCoord(valeur: number, positif: string, negatif: string): string {
  return `${Math.abs(valeur).toFixed(4)}° ${valeur >= 0 ? positif : negatif}`
}

// Présentation du terrain et du projet (première section du document).
async function blocsTerrain(terrain: Terrain | null): Promise<BlocRapport[]> {
  const blocs: BlocRapport[] = [titre(1, 'Présentation du terrain et du projet', true)]
  if (!terrain) {
    blocs.push(paragraphe('Informations de terrain indisponibles.'))
    return blocs
  }

  blocs.push(titre(2, 'Localisation'))
  blocs.push(
    liste([
      `Nom du ${estTerritoire(terrain) ? 'territoire' : 'terrain'} : ${terrain.nom}`,
      `Coordonnées géographiques : ${formatCoord(terrain.ancrage_lat, 'N', 'S')}, ${formatCoord(terrain.ancrage_lon, 'E', 'O')}`,
      `Orientation : ${terrain.rotation_deg}° (rotation du plan par rapport au nord)`,
      `Échelle : 1 cellule de grille = ${terrain.taille_cellule_m} m`,
    ]),
  )
  const contour = (terrain.contour as [number, number][] | null) ?? null
  if (contour && contour.length >= 3) {
    blocs.push(paragraphe('Forme de la parcelle (contour) :'))
    blocs.push(
      image(
        await rendreContourTerrain(contour, terrain.rotation_deg, terrain.taille_cellule_m),
        'Contour du terrain',
      ),
    )
  }

  blocs.push(titre(2, 'Le projet'))
  blocs.push(
    paragraphe(
      'Les informations détaillées du projet sont en cours de développement dans l’application. Elles apparaîtront dès qu’elles seront renseignées :',
    ),
  )
  blocs.push(
    liste([
      'Contexte : en cours de développement',
      'Zone climatique : en cours de développement',
      'Type de sol : en cours de développement',
    ]),
  )
  return blocs
}

// Sections d'introduction issues du paramétrage : objet/objectif et méthode.
function blocsIntro(config: RapportConfig | null): BlocRapport[] {
  if (!config) return []
  const blocs: BlocRapport[] = []
  if (config.objet || config.objectif) {
    blocs.push(titre(1, 'Objet et objectif du document', true))
    if (config.objet) blocs.push(paragraphe(config.objet))
    if (config.objectif) blocs.push(paragraphe(config.objectif))
  }
  if (config.methode) {
    blocs.push(titre(1, 'La méthode d’habitat permacole', true))
    blocs.push(paragraphe(config.methode))
  }
  return blocs
}

export async function composerRapport(opts: {
  principal: ScenarioDetail
  variantes: ScenarioDetail[]
  catalogue: Catalogue
  terrain: Terrain | null
  typesFlux: TypeFlux[] | undefined
  notations: Map<number, Notation | null>
  config: RapportConfig | null
}): Promise<RapportPayload> {
  const contour = (opts.terrain?.contour as [number, number][] | undefined) ?? null
  const rotationDeg = opts.terrain?.rotation_deg ?? 0
  const tailleCelluleM = opts.terrain?.taille_cellule_m ?? 0.4
  const territoire = estTerritoire(opts.terrain ?? undefined)
  const corps: BlocRapport[] = []

  // Introduction (objet/objectif, méthode), présentation du terrain, puis scénarios.
  corps.push(...blocsIntro(opts.config))
  corps.push(...(await blocsTerrain(opts.terrain)))
  corps.push(
    ...(await blocsScenario(
      opts.principal,
      opts.catalogue,
      contour,
      rotationDeg,
      tailleCelluleM,
      opts.typesFlux,
      opts.notations.get(opts.principal.id) ?? null,
      opts.config,
      territoire,
      { estVariante: false },
    )),
  )
  for (const variante of opts.variantes) {
    corps.push(
      ...(await blocsScenario(
        variante,
        opts.catalogue,
        contour,
        rotationDeg,
        tailleCelluleM,
        opts.typesFlux,
        opts.notations.get(variante.id) ?? null,
        opts.config,
        territoire,
        {
          estVariante: true,
          principal: opts.principal,
          diff: calculerDiff(opts.principal, variante),
        },
      )),
    )
  }

  const date = new Date().toLocaleDateString('fr-FR')
  const substituer = (t: string) =>
    t
      .replaceAll('{terrain}', opts.terrain?.nom ?? '')
      .replaceAll('{scenario}', opts.principal.nom)
      .replaceAll('{date}', date)

  const nomFichier = `rapport-${opts.principal.nom}`.replace(/[^\w-]+/g, '_').toLowerCase()
  return {
    titre: `Rapport de design — ${opts.principal.nom}`,
    nom_fichier: nomFichier,
    entete: opts.config?.entete ? substituer(opts.config.entete) : undefined,
    pied_de_page: opts.config?.pied_de_page ? substituer(opts.config.pied_de_page) : undefined,
    // Vraie table des matières (cliquable, numéros de page), puis le corps.
    blocs: [{ type: 'sommaire' }, ...corps],
  }
}
