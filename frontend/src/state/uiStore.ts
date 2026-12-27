import { create } from 'zustand'

import type { ElementScenario, PrimitiveGeometrique } from '../api/client'
import type { Camera, Point2D } from '../canvas/projection'
import type { VisibiliteLocale } from '../utils/visibiliteLocale'

// État local/UI uniquement — l'état serveur reste dans React Query.
export interface OutilArme {
  type: string
  primitive: PrimitiveGeometrique
}

export interface Bulle {
  texte: string
  monde: Point2D | null
  cle: number
}

export type SystemeUnites = 'metrique' | 'imperial'
export type VueGeometrie = 'esquisse' | 'terrain'
export type PanneauLateral = 'element' | 'calques' | 'echanges' | 'signalements' | 'tableau_bord' | 'notation'

interface UIState {
  camera: Camera
  setCamera: (camera: Camera) => void
  // Branche carte-3d : moteur de rendu (Pixi isométrique ou Three.js avec
  // relief réel), basculable pendant la transition ; mémorisé localement.
  moteur3D: boolean
  basculerMoteur3D: () => void
  // Exagération verticale du relief en 3D (1 = réel).
  exagerationRelief: number
  setExagerationRelief: (facteur: number) => void
  resetCamera: () => void

  outilArme: OutilArme | null
  armerOutil: (outil: OutilArme) => void
  desarmerOutil: () => void

  traceEnCours: [number, number][]
  ajouterPointTrace: (point: [number, number]) => void
  viderTrace: () => void

  // Sélection multiple (spec 12.2) : le dernier id est la sélection principale.
  selectionIds: number[]
  setSelection: (ids: number[]) => void
  toggleSelection: (id: number) => void

  // Presse-papier d'éléments : snapshots de propriétés, sans lien vers l'original.
  // Chaque collage crée un nouvel objet indépendant, décalé progressivement.
  pressePapier: ElementScenario[]
  nbCollages: number
  copier: (elements: ElementScenario[]) => void
  enregistrerCollage: () => void

  selectionFluxId: number | null
  setSelectionFlux: (id: number | null) => void

  // Mode dédié de création de flux (spec 12.11) : source puis destination.
  modeFlux: boolean
  fluxSourceId: number | null
  setModeFlux: (actif: boolean) => void
  setFluxSource: (id: number | null) => void

  // Bascule esquisse / vérifié terrain, globale au scénario (spec 12.5).
  vueGeometrie: VueGeometrie
  setVueGeometrie: (vue: VueGeometrie) => void

  // Préférence d'unités (spec 12.9) : stockage canonique métrique, conversion à l'affichage.
  unites: SystemeUnites
  setUnites: (unites: SystemeUnites) => void

  panneau: PanneauLateral
  setPanneau: (panneau: PanneauLateral) => void

  // Panneau épinglé : la sélection d'un élément ne rebascule pas
  // automatiquement sur la vue « Élément » (comportement par défaut sinon).
  panneauEpingle: boolean
  basculerEpingle: () => void

  // Panneaux latéraux (catalogue à gauche, panneau de propriétés à droite)
  // masqués pour agrandir le canevas — bascule « hamburger » de l'en-tête.
  panneauxMasques: boolean
  basculerPanneaux: () => void

  // Fiche d'info au survol (avec surbrillance) activée à la demande. De toute
  // façon automatique quand les panneaux sont masqués (plus de panneau Élément).
  ficheSurvol: boolean
  basculerFicheSurvol: () => void

  // Calque « vecteurs de pente » : flèches auto-générées depuis les courbes de
  // niveau (opt-in, masqué par défaut).
  afficherVecteursPente: boolean
  setAfficherVecteursPente: (actif: boolean) => void

  // Pastilles « ressources liées par l'ERP » sur le plan (2D et 3D), affichées
  // par défaut ; préférence mémorisée.
  afficherRessources: boolean
  basculerRessources: () => void
  // Icônes « commentaires » sur le plan (2D et 3D), idem.
  afficherCommentaires: boolean
  basculerCommentaires: () => void
  // Alertes de conception (pentes inversées des baissières), idem.
  afficherAlertes: boolean
  basculerAlertes: () => void

  // Zones de sol du terrain, masquées par défaut ; idem.
  afficherSols: boolean
  setAfficherSols: (affichees: boolean) => void

  // Parcelles cadastrales par-dessus le fond ou le sol, masquées par défaut ; idem.
  afficherCadastre: boolean
  basculerCadastre: () => void
  opaciteCadastre: number // 0 à 1
  setOpaciteCadastre: (opacite: number) => void
  etatCadastre: 'pret' | 'chargement' | 'indisponible'
  setEtatCadastre: (etat: 'pret' | 'chargement' | 'indisponible') => void

  // Éléments d'autres cartes (territoire du terrain, terrains du territoire),
  // affichés par défaut ; idem.
  afficherAssocies: boolean
  basculerAssocies: () => void
  // Perspective du territoire montrée seule (clé de `perspectivesTerritoire`), le
  // temps d'y travailler. Affichage seulement.
  perspectiveIsolee: string | null
  isolerPerspective: (cle: string | null) => void
  // Vue plan d'avant l'ouverture d'un territoire, qui s'ouvre toujours en plan ;
  // null hors d'un territoire.
  planAvantTerritoire: boolean | null

  // Animations de la carte (courant de l'eau), activées par défaut sauf si le
  // système demande de les réduire ; préférence mémorisée, qui prime alors.
  animations: boolean
  setAnimations: (actives: boolean) => void

  // Masquage en lecture (sans tenir le stylo) : local à l'affichage, jamais
  // enregistré (utils/visibiliteLocale.ts).
  visibiliteLocale: VisibiliteLocale
  setVisibiliteLocale: (cles: string[], visible: boolean) => void
  effacerVisibiliteLocale: () => void

  // Demande d'ouverture du dialogue de texture (depuis le menu contextuel) sur
  // l'élément sélectionné ; le panneau élément l'ouvre puis remet à false.
  demandeTexture: boolean
  // Bulle éphémère sur le plan (2D ou 3D) : issue d'un geste, au-dessus d'un
  // point du monde (null : au centre). `cle` distingue deux bulles identiques.
  bulle: Bulle | null
  afficherBulle: (texte: string, monde: Point2D | null) => void
  effacerBulle: () => void
  // Saisie flottante d'un commentaire (clic droit « Commenter… »), posée à
  // l'endroit du clic, dans le cadre de la carte (2D ou 3D).
  saisieCommentaire: { elementId: number; x: number; y: number } | null
  setSaisieCommentaire: (saisie: { elementId: number; x: number; y: number } | null) => void
  // Fenêtre de tous les commentaires du design (classés par élément).
  fenetreCommentaires: boolean
  setFenetreCommentaires: (ouverte: boolean) => void
  setDemandeTexture: (actif: boolean) => void

  // Demande de recentrage du canevas sur un élément/flux (depuis le panneau
  // Perspectives). IsoCanvas la consomme puis la remet à null.
  demandeCentrage: { type: 'element' | 'flux'; id: number } | null
  demanderCentrage: (cible: { type: 'element' | 'flux'; id: number }) => void
  effacerCentrage: () => void
}

const CAMERA_INITIALE: Camera = { panX: 420, panY: 160, zoom: 1, rotation: 0 }

const unitesInitiales = (): SystemeUnites =>
  (typeof localStorage !== 'undefined' && (localStorage.getItem('permadesign.unites') as SystemeUnites)) ||
  'metrique'

const animationsInitiales = (): boolean => {
  const choix = typeof localStorage === 'undefined' ? null : localStorage.getItem('permadesign.animations')
  if (choix !== null) return choix !== '0'
  return typeof matchMedia === 'undefined' || !matchMedia('(prefers-reduced-motion: reduce)').matches
}

const opaciteCadastreInitiale = (): number => {
  const gardee = typeof localStorage === 'undefined' ? NaN : Number(localStorage.getItem('permadesign.cadastre.opacite'))
  return gardee > 0 && gardee <= 1 ? gardee : 0.6
}

export const useUIStore = create<UIState>((set) => ({
  camera: CAMERA_INITIALE,
  setCamera: (camera) => set({ camera }),
  moteur3D: typeof localStorage !== 'undefined' && localStorage.getItem('permadesign.moteur3d') === '1',
  basculerMoteur3D: () =>
    set((s) => {
      localStorage.setItem('permadesign.moteur3d', s.moteur3D ? '0' : '1')
      return { moteur3D: !s.moteur3D }
    }),
  exagerationRelief: 1,
  setExagerationRelief: (facteur) => set({ exagerationRelief: facteur }),
  resetCamera: () => set({ camera: CAMERA_INITIALE }),

  outilArme: null,
  armerOutil: (outil) =>
    set({ outilArme: outil, traceEnCours: [], selectionIds: [], selectionFluxId: null, modeFlux: false }),
  desarmerOutil: () => set({ outilArme: null, traceEnCours: [] }),

  traceEnCours: [],
  ajouterPointTrace: (point) => set((s) => ({ traceEnCours: [...s.traceEnCours, point] })),
  viderTrace: () => set({ traceEnCours: [] }),

  selectionIds: [],
  setSelection: (ids) => set({ selectionIds: ids, selectionFluxId: null }),
  toggleSelection: (id) =>
    set((s) => ({
      selectionIds: s.selectionIds.includes(id)
        ? s.selectionIds.filter((i) => i !== id)
        : [...s.selectionIds, id],
      selectionFluxId: null,
    })),

  selectionFluxId: null,
  setSelectionFlux: (id) => set({ selectionFluxId: id, selectionIds: id !== null ? [] : [] }),

  pressePapier: [],
  nbCollages: 0,
  copier: (elements) => set({ pressePapier: elements, nbCollages: 0 }),
  enregistrerCollage: () => set((s) => ({ nbCollages: s.nbCollages + 1 })),

  modeFlux: false,
  fluxSourceId: null,
  setModeFlux: (actif) => set({ modeFlux: actif, fluxSourceId: null, outilArme: null, traceEnCours: [] }),
  setFluxSource: (id) => set({ fluxSourceId: id }),

  vueGeometrie: 'esquisse',
  setVueGeometrie: (vue) => set({ vueGeometrie: vue }),

  unites: unitesInitiales(),
  setUnites: (unites) => {
    localStorage.setItem('permadesign.unites', unites)
    set({ unites })
  },

  panneau: 'element',
  setPanneau: (panneau) => set({ panneau }),

  panneauEpingle: false,
  basculerEpingle: () => set((s) => ({ panneauEpingle: !s.panneauEpingle })),

  panneauxMasques: false,
  basculerPanneaux: () => set((s) => ({ panneauxMasques: !s.panneauxMasques })),

  ficheSurvol: false,
  basculerFicheSurvol: () => set((s) => ({ ficheSurvol: !s.ficheSurvol })),

  afficherVecteursPente: false,
  setAfficherVecteursPente: (actif) => set({ afficherVecteursPente: actif }),
  afficherRessources: typeof localStorage === 'undefined' || localStorage.getItem('permadesign.ressources') !== '0',
  basculerRessources: () =>
    set((s) => {
      localStorage.setItem('permadesign.ressources', s.afficherRessources ? '0' : '1')
      return { afficherRessources: !s.afficherRessources }
    }),
  afficherCommentaires:
    typeof localStorage === 'undefined' || localStorage.getItem('permadesign.commentaires') !== '0',
  basculerCommentaires: () =>
    set((s) => {
      localStorage.setItem('permadesign.commentaires', s.afficherCommentaires ? '0' : '1')
      return { afficherCommentaires: !s.afficherCommentaires }
    }),
  afficherAlertes: typeof localStorage === 'undefined' || localStorage.getItem('permadesign.alertes') !== '0',
  basculerAlertes: () =>
    set((s) => {
      localStorage.setItem('permadesign.alertes', s.afficherAlertes ? '0' : '1')
      return { afficherAlertes: !s.afficherAlertes }
    }),
  afficherSols: typeof localStorage !== 'undefined' && localStorage.getItem('permadesign.sols') === '1',
  setAfficherSols: (affichees) => {
    localStorage.setItem('permadesign.sols', affichees ? '1' : '0')
    set({ afficherSols: affichees })
  },
  afficherCadastre: typeof localStorage !== 'undefined' && localStorage.getItem('permadesign.cadastre') === '1',
  basculerCadastre: () =>
    set((s) => {
      localStorage.setItem('permadesign.cadastre', s.afficherCadastre ? '0' : '1')
      return { afficherCadastre: !s.afficherCadastre }
    }),
  opaciteCadastre: opaciteCadastreInitiale(),
  setOpaciteCadastre: (opacite) => {
    localStorage.setItem('permadesign.cadastre.opacite', String(opacite))
    set({ opaciteCadastre: opacite })
  },
  etatCadastre: 'pret',
  setEtatCadastre: (etat) => set({ etatCadastre: etat }),
  afficherAssocies: typeof localStorage === 'undefined' || localStorage.getItem('permadesign.associes') !== '0',
  basculerAssocies: () =>
    set((s) => {
      localStorage.setItem('permadesign.associes', s.afficherAssocies ? '0' : '1')
      return { afficherAssocies: !s.afficherAssocies }
    }),
  perspectiveIsolee: null,
  isolerPerspective: (cle) => set({ perspectiveIsolee: cle }),
  planAvantTerritoire: null,
  animations: animationsInitiales(),
  setAnimations: (actives) => {
    localStorage.setItem('permadesign.animations', actives ? '1' : '0')
    set({ animations: actives })
  },
  visibiliteLocale: {},
  setVisibiliteLocale: (cles, visible) =>
    set((s) => ({
      visibiliteLocale: { ...s.visibiliteLocale, ...Object.fromEntries(cles.map((c) => [c, visible])) },
    })),
  effacerVisibiliteLocale: () => set({ visibiliteLocale: {} }),

  demandeTexture: false,
  setDemandeTexture: (actif) => set({ demandeTexture: actif }),
  bulle: null,
  afficherBulle: (texte, monde) => set((s) => ({ bulle: { texte, monde, cle: (s.bulle?.cle ?? 0) + 1 } })),
  effacerBulle: () => set({ bulle: null }),
  saisieCommentaire: null,
  setSaisieCommentaire: (saisie) => set({ saisieCommentaire: saisie }),
  fenetreCommentaires: false,
  setFenetreCommentaires: (ouverte) => set({ fenetreCommentaires: ouverte }),

  demandeCentrage: null,
  demanderCentrage: (cible) => set({ demandeCentrage: cible }),
  effacerCentrage: () => set({ demandeCentrage: null }),
}))
