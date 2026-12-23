import type { components } from '../types/api'
import { getToken, jetonRemplace, setToken } from './token'

export type Utilisateur = components['schemas']['UserOut']
export type TokenReponse = components['schemas']['TokenOut']
export type RegisterRequest = components['schemas']['RegisterRequest']
export type ProfilUpdate = components['schemas']['ProfilUpdate']
export type MotDePasseUpdate = components['schemas']['MotDePasseUpdate']
export type Partage = components['schemas']['PartageOut']
export type Verrou = components['schemas']['VerrouOut']
export type VerrouAction = components['schemas']['VerrouActionOut']

export type Terrain = components['schemas']['TerrainOut']
export type TerrainCandidat = components['schemas']['TerrainCandidatOut']
export type TerritoireDuTerrain = components['schemas']['TerritoireDuTerrainOut']
export type OmbresRequest = components['schemas']['OmbresRequest']
export type OmbresResultat = components['schemas']['OmbresOut']
export type TerrainCreate = components['schemas']['TerrainCreate']
export type TerrainUpdate = components['schemas']['TerrainUpdate']
export type Scenario = components['schemas']['ScenarioOut']
export type ScenarioDetail = components['schemas']['ScenarioDetailOut']
export type ScenarioCreate = components['schemas']['ScenarioCreate']
export type ScenarioUpdate = components['schemas']['ScenarioUpdate']
export type VersionScenario = components['schemas']['VersionOut']
export type VersionCreate = components['schemas']['VersionCreate']
export type PropositionVersion = components['schemas']['PropositionVersionOut']
export type ElementScenario = components['schemas']['ElementOut']
export type ElementCreate = components['schemas']['ElementCreate']
export type GenerationBaissieres = components['schemas']['GenerationBaissieresOut']
export type ElementUpdate = components['schemas']['ElementUpdate']
export type ImportRequest = components['schemas']['ImportRequest']
export type ImportElementIn = components['schemas']['ImportElementIn']
export type ImportResultat = components['schemas']['ImportResultat']
export type Geometrie = ElementScenario['geometrie']
export type PrimitiveGeometrique = ElementScenario['primitive_geometrique']
export type CategorieErp = ElementScenario['categorie_erp']
export type Catalogue = components['schemas']['CatalogueOut']
export type TypeCatalogue = components['schemas']['TypeCatalogueOut']
export type Perspective = components['schemas']['PerspectiveOut']
export type Annotation = components['schemas']['AnnotationOut']
export type AnnotationUpdate = components['schemas']['AnnotationUpdate']
export type Commentaire = components['schemas']['CommentaireOut']
export type FluxScenario = components['schemas']['FluxOut']
export type FluxCreate = components['schemas']['FluxCreate']
export type FluxUpdate = components['schemas']['FluxUpdate']
export type TypeFlux = components['schemas']['TypeFluxOut']
export type Avancement = components['schemas']['AvancementOut']
export type SignalementScenario = components['schemas']['SignalementOut']
export type SolutionChevauchement = SignalementScenario['solutions'][number]
export type Indicateurs = components['schemas']['IndicateursOut']
export type Notation = components['schemas']['NotationOut']
export type GuildeModele = components['schemas']['GuildeModeleOut']
export type RendementSnapshot = components['schemas']['RendementSnapshotOut']
export type CaptureTerrain = components['schemas']['GeometrieSnapshotOut']
export type Ecart = components['schemas']['EcartOut']
export type EtapeLivraison = components['schemas']['EtapeOut']
export type LivraisonCreate = components['schemas']['LivraisonCreate']
export type LivraisonResultat = components['schemas']['LivraisonResultatOut']
export type RessourceLiee = components['schemas']['RessourceLieeOut']
export type RessourcesScenario = components['schemas']['RessourcesScenarioOut']
export type DetailRessource = components['schemas']['DetailRessourceOut']
export type ResultatGeocodage = components['schemas']['ResultatGeocodage']
export type Mnt = components['schemas']['MntOut']
export type Climat = components['schemas']['ClimatOut']
export type ClimatSaisie = components['schemas']['ClimatSaisie']
export type Precipitations = components['schemas']['PrecipitationsOut']
export type PrecipitationsSaisie = components['schemas']['PrecipitationsSaisie']
export type Pedologie = components['schemas']['PedologieOut']
export type PedologieSaisie = components['schemas']['PedologieSaisie']
export type Hydraulique = components['schemas']['HydrauliqueOut']
export type HydrauliqueBaissiere = components['schemas']['HydrauliqueBaissiereOut']
export type LimitesUpdate = components['schemas']['LimitesUpdate']
export type JetonIntegration = components['schemas']['JetonIntegrationOut']
export type JetonIntegrationCree = components['schemas']['JetonIntegrationCree']

// Relief réel d'un terrain : métadonnées + altitudes (m), ligne 0 au nord,
// nb_lignes × nb_colonnes, dans le repère local du terrain (voir utils/geo.ts).
export interface ReliefTerrain {
  mnt: Mnt
  altitudes: Float32Array
}

// Modelé du terrain d'un scénario : patchs Δz (m) des ouvrages à ajouter au
// relief initial (jamais modifié), et bilan déblai / remblai en place.
export type BilanModele = components['schemas']['BilanModeleOut']
export interface PatchModele extends Omit<components['schemas']['PatchModeleOut'], 'deltas_b64'> {
  deltas: Float32Array // nb_lignes × nb_colonnes, ligne 0 au nord
}
export interface ModeleTerrain {
  disponible: boolean
  patchs: PatchModele[]
  bilan: BilanModele
}

function decoderFloat32(base64: string): Float32Array {
  const binaire = atob(base64)
  const octets = new Uint8Array(binaire.length)
  for (let i = 0; i < binaire.length; i++) octets[i] = binaire.charCodeAt(i)
  return new Float32Array(octets.buffer)
}

async function obtenirModeleTerrain(scenarioId: number): Promise<ModeleTerrain> {
  const brut = await request<components['schemas']['ModeleTerrainOut']>(`/scenarios/${scenarioId}/modele-terrain`)
  return {
    disponible: brut.disponible,
    bilan: brut.bilan,
    patchs: brut.patchs.map(({ deltas_b64, ...p }) => ({ ...p, deltas: decoderFloat32(deltas_b64) })),
  }
}

// Erreur d'API portant le statut HTTP (ex. 404 = ressource absente).
export class ErreurApi extends Error {
  readonly statut: number
  constructor(message: string, statut: number) {
    super(message)
    this.statut = statut
  }
}

export interface RapportConfig {
  entete: string
  pied_de_page: string
  objet: string
  objectif: string
  methode: string
  perspectives: Record<string, string>
}

const BASE = '/api'

function entetesAuth(supplementaires?: HeadersInit, token = getToken()): HeadersInit {
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...supplementaires,
  }
}

// Appel authentifié ; lève ErreurApi si la réponse n'est pas OK.
async function envoyer(path: string, init?: RequestInit): Promise<Response> {
  const token = getToken()
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: entetesAuth(init?.headers, token),
  })
  if (!response.ok) {
    // Session expirée/invalide : on purge le jeton et on recharge vers le login
    // (uniquement si un jeton existait — une tentative de login qui échoue ne
    // doit pas déclencher ce comportement). Jeton remplacé entre-temps
    // (changement de mot de passe, ici ou dans un autre onglet) : on le garde.
    if (response.status === 401 && token && token === getToken()) {
      if (!jetonRemplace()) setToken(null)
      window.location.reload()
    }
    const corps = await response.json().catch(() => null)
    const detail = corps?.detail
    throw new ErreurApi(
      typeof detail === 'string' ? detail : (JSON.stringify(detail) ?? `Erreur API ${response.status}`),
      response.status,
    )
  }
  return response
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await envoyer(path, init)
  if (response.status === 204) return undefined as T
  return response.json()
}

// Relief du terrain, ou null s'il n'a pas encore été importé (404).
async function obtenirRelief(terrainId: number): Promise<ReliefTerrain | null> {
  try {
    const [mnt, binaire] = await Promise.all([
      request<Mnt>(`/terrains/${terrainId}/mnt`),
      envoyer(`/terrains/${terrainId}/mnt/altitudes`).then((r) => r.arrayBuffer()),
    ])
    // Float32 little-endian côté serveur : ordre natif de toutes les plateformes
    // navigateur courantes (x86, ARM).
    return { mnt, altitudes: new Float32Array(binaire) }
  } catch (e) {
    if (e instanceof ErreurApi && e.statut === 404) return null
    throw e
  }
}

const post = (corps: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(corps) })
const put = (corps: unknown): RequestInit => ({ method: 'PUT', body: JSON.stringify(corps) })

export const api = {
  // --- Authentification ---
  register: (data: RegisterRequest) => request<TokenReponse>('/auth/register', post(data)),
  login: (email: string, mot_de_passe: string) =>
    request<TokenReponse>('/auth/login', post({ email, mot_de_passe })),
  moi: () => request<Utilisateur>('/auth/me'),
  majProfil: (data: ProfilUpdate) => request<Utilisateur>('/auth/me', put(data)),
  changerMotDePasse: (data: MotDePasseUpdate) =>
    request<TokenReponse>('/auth/me/mot-de-passe', put(data)),

  // --- Partage & verrou d'un scénario ---
  definirVisibilite: (scenarioId: number, visibilite: 'prive' | 'public') =>
    request<Scenario>(`/scenarios/${scenarioId}/visibilite`, put({ visibilite })),
  listerPartages: (scenarioId: number) =>
    request<Partage[]>(`/scenarios/${scenarioId}/partages`),
  ajouterPartage: (scenarioId: number, email: string, role: 'viewer' | 'editor') =>
    request<Partage>(`/scenarios/${scenarioId}/partages`, post({ email, role })),
  retirerPartage: (scenarioId: number, userId: number) =>
    request<void>(`/scenarios/${scenarioId}/partages/${userId}`, { method: 'DELETE' }),
  etatVerrou: (scenarioId: number) => request<Verrou>(`/scenarios/${scenarioId}/verrou`),
  acquerirVerrou: (scenarioId: number) =>
    request<VerrouAction>(`/scenarios/${scenarioId}/verrou/acquerir`, { method: 'POST' }),
  battementVerrou: (scenarioId: number) =>
    request<VerrouAction>(`/scenarios/${scenarioId}/verrou/battement`, { method: 'POST' }),
  libererVerrou: (scenarioId: number) =>
    request<void>(`/scenarios/${scenarioId}/verrou/liberer`, { method: 'POST' }),

  // --- Intégrations externes (jetons d'application, propriétaire) ---
  listerJetonsIntegration: (scenarioId: number) =>
    request<JetonIntegration[]>(`/scenarios/${scenarioId}/integrations`),
  creerJetonIntegration: (scenarioId: number, nom: string) =>
    request<JetonIntegrationCree>(`/scenarios/${scenarioId}/integrations`, post({ nom })),
  revoquerJetonIntegration: (scenarioId: number, jetonId: number) =>
    request<void>(`/scenarios/${scenarioId}/integrations/${jetonId}`, { method: 'DELETE' }),

  listerTerrains: () => request<Terrain[]>('/terrains'),
  creerTerrain: (data: TerrainCreate) => request<Terrain>('/terrains', post(data)),
  obtenirTerrain: (terrainId: number) => request<Terrain>(`/terrains/${terrainId}`),
  proposerCodeTerrain: (nom: string, terrainId?: number) =>
    request<{ code: string }>(
      `/terrains/code-propose?${new URLSearchParams({ nom, ...(terrainId ? { terrain_id: String(terrainId) } : {}) })}`,
    ),
  obtenirClimat: (terrainId: number) => request<Climat>(`/terrains/${terrainId}/climat`),
  saisirClimat: (terrainId: number, data: ClimatSaisie) =>
    request<Climat>(`/terrains/${terrainId}/climat`, put(data)),
  reestimerClimat: (terrainId: number) => request<Climat>(`/terrains/${terrainId}/climat/reestimer`, post({})),
  obtenirPrecipitations: (terrainId: number) => request<Precipitations>(`/terrains/${terrainId}/precipitations`),
  saisirPrecipitations: (terrainId: number, data: PrecipitationsSaisie) =>
    request<Precipitations>(`/terrains/${terrainId}/precipitations`, put(data)),
  reestimerPrecipitations: (terrainId: number) =>
    request<Precipitations>(`/terrains/${terrainId}/precipitations/reestimer`, post({})),
  obtenirPedologie: (terrainId: number) => request<Pedologie>(`/terrains/${terrainId}/pedologie`),
  saisirPedologie: (terrainId: number, data: PedologieSaisie) =>
    request<Pedologie>(`/terrains/${terrainId}/pedologie`, put(data)),
  reestimerPedologie: (terrainId: number) =>
    request<Pedologie>(`/terrains/${terrainId}/pedologie/reestimer`, post({})),
  obtenirRelief,
  obtenirModeleTerrain,
  obtenirAvancement: (scenarioId: number) => request<Avancement | null>(`/scenarios/${scenarioId}/avancement`),
  obtenirHydraulique: (scenarioId: number) => request<Hydraulique>(`/scenarios/${scenarioId}/hydraulique`),
  modifierLimites: (terrainId: number, data: LimitesUpdate) =>
    request<Terrain>(`/terrains/${terrainId}/limites`, put(data)),
  importerRelief: (terrainId: number) => request<Mnt>(`/terrains/${terrainId}/mnt`, { method: 'POST' }),
  modifierTerrain: (terrainId: number, data: TerrainUpdate) =>
    request<Terrain>(`/terrains/${terrainId}`, put(data)),

  listerScenarios: (terrainId: number) => request<Scenario[]>(`/terrains/${terrainId}/scenarios`),
  // Scénario initial (terrain vide) ou dérivé (`depuis_scenario_id`).
  creerScenario: (terrainId: number, data: ScenarioCreate) =>
    request<Scenario>(`/terrains/${terrainId}/scenarios`, post(data)),
  modifierScenario: (scenarioId: number, data: ScenarioUpdate) =>
    request<Scenario>(`/scenarios/${scenarioId}`, put(data)),
  // Versions : instantanés immuables, nommés et numérotés.
  listerVersions: (scenarioId: number) => request<VersionScenario[]>(`/scenarios/${scenarioId}/versions`),
  propositionVersion: (scenarioId: number) =>
    request<PropositionVersion>(`/scenarios/${scenarioId}/versions/proposition`),
  // Le scénario tel qu'il était à une version (lecture seule).
  obtenirScenarioVersion: (scenarioId: number, versionId: number) =>
    request<ScenarioDetail>(`/scenarios/${scenarioId}/versions/${versionId}/scenario`),
  creerVersion: (scenarioId: number, data: VersionCreate) =>
    request<VersionScenario>(`/scenarios/${scenarioId}/versions`, post(data)),
  obtenirScenario: (scenarioId: number) => request<ScenarioDetail>(`/scenarios/${scenarioId}`),
  // Scénario de référence du terrain (repère de travail : tous sont livrables).
  definirScenarioReference: (scenarioId: number) =>
    request<Scenario>(`/scenarios/${scenarioId}/reference`, { method: 'PUT' }),
  obtenirRapportConfig: () => request<RapportConfig>('/rapport-config'),
  // Rapport ODT : renvoie le fichier binaire (l'arbre de document est composé côté client).
  genererRapportOdt: async (payload: unknown): Promise<Blob> => {
    const response = await fetch(`${BASE}/rapport-odt`, {
      method: 'POST',
      headers: entetesAuth(),
      body: JSON.stringify(payload),
    })
    if (!response.ok) throw new Error(`Erreur lors de la génération du rapport (${response.status})`)
    return response.blob()
  },

  obtenirCatalogue: () => request<Catalogue>('/catalogue'),
  listerTypesFlux: () => request<TypeFlux[]>('/types-flux'),
  rechercherGuildes: (zone: number | null) =>
    request<GuildeModele[]>(`/referentiel/guildes${zone != null ? `?zone=${zone}` : ''}`),

  importerElements: (scenarioId: number, data: ImportRequest) =>
    request<ImportResultat>(`/scenarios/${scenarioId}/elements/import`, post(data)),
  importerDepuisPermaguild: (scenarioId: number) =>
    request<ImportResultat>(`/scenarios/${scenarioId}/elements/import-permaguild`, {
      method: 'POST',
    }),
  creerElement: (scenarioId: number, data: ElementCreate) =>
    request<ElementScenario>(`/scenarios/${scenarioId}/elements`, post(data)),
  creerZoneSol: (terrainId: number, data: ElementCreate) =>
    request<ElementScenario>(`/terrains/${terrainId}/zones-sol`, post(data)),
  modifierElement: (elementId: number, data: ElementUpdate) =>
    request<ElementScenario>(`/elements/${elementId}`, put(data)),
  supprimerElement: (elementId: number) =>
    request<void>(`/elements/${elementId}`, { method: 'DELETE' }),
  // Annule une suppression : le serveur rend l'élément tel qu'il était (même id).
  restaurerElement: (elementId: number) =>
    request<ElementScenario>(`/elements/${elementId}/restore`, { method: 'POST' }),
  // (Re)trace les baissières d'une zone. 409 si des retouches à la main seraient
  // perdues et que `ecraserRetouches` est faux.
  genererBaissieres: (zoneId: number, ecraserRetouches: boolean) =>
    request<GenerationBaissieres>(
      `/elements/${zoneId}/baissieres?ecraser_retouches=${ecraserRetouches}`,
      post({}),
    ),
  // --- Territoires (spec 15) ---
  listerCandidats: (territoireId: number) =>
    request<TerrainCandidat[]>(`/terrains/${territoireId}/terrains-candidats`),
  integrerTerrains: (territoireId: number, terrainIds: number[]) =>
    request<TerrainCandidat[]>(`/terrains/${territoireId}/terrains-integres`, post({ terrain_ids: terrainIds })),
  retirerTerrain: (territoireId: number, terrainId: number) =>
    request<void>(`/terrains/${territoireId}/terrains-integres/${terrainId}`, { method: 'DELETE' }),
  territoiresDuTerrain: (terrainId: number) =>
    request<TerritoireDuTerrain[]>(`/terrains/${terrainId}/territoires`),
  elementsAssocies: (terrainId: number) =>
    request<ElementScenario[]>(`/terrains/${terrainId}/elements-associes`),
  calculerOmbres: (scenarioId: number, data: OmbresRequest) =>
    request<OmbresResultat>(`/scenarios/${scenarioId}/ombres`, post(data)),
  regrouperElements: (scenarioId: number, elementIds: number[], nom: string) =>
    request<ElementScenario>(
      `/scenarios/${scenarioId}/elements/regrouper`,
      post({ element_ids: elementIds, nom }),
    ),
  ajouterCapture: (elementId: number, geometrie: Geometrie) =>
    request<CaptureTerrain>(`/elements/${elementId}/captures-terrain`, post({ geometrie })),
  obtenirEcart: (elementId: number) => request<Ecart>(`/elements/${elementId}/ecart`),

  estimerRendement: (elementId: number, params: Record<string, unknown>) =>
    request<RendementSnapshot>(`/elements/${elementId}/rendement/estimer`, post(params)),
  rendementManuel: (elementId: number, valeur: number, unite = 'kg/an') =>
    request<RendementSnapshot>(`/elements/${elementId}/rendement`, post({ valeur, unite })),
  historiqueRendement: (elementId: number) =>
    request<RendementSnapshot[]>(`/elements/${elementId}/rendement`),

  creerPerspective: (scenarioId: number, nom: string) =>
    request<Perspective>(`/scenarios/${scenarioId}/perspectives`, post({ nom })),
  renommerPerspective: (perspectiveId: number, nom: string) =>
    request<Perspective>(`/perspectives/${perspectiveId}`, put({ nom })),
  supprimerPerspective: (perspectiveId: number) =>
    request<void>(`/perspectives/${perspectiveId}`, { method: 'DELETE' }),
  restaurerPerspective: (scenarioId: number, perspective: Perspective) =>
    request<Perspective>(`/scenarios/${scenarioId}/perspectives/restore`, post(perspective)),
  ajouterElementPerspective: (perspectiveId: number, elementId: number) =>
    request<Perspective>(`/perspectives/${perspectiveId}/elements/${elementId}`, { method: 'POST' }),
  retirerElementPerspective: (perspectiveId: number, elementId: number) =>
    request<Perspective>(`/perspectives/${perspectiveId}/elements/${elementId}`, {
      method: 'DELETE',
    }),

  creerAnnotation: (scenarioId: number, elementId: number, texte?: string) =>
    request<Annotation>(`/scenarios/${scenarioId}/annotations`, post({ element_id: elementId, ...(texte != null ? { texte } : {}) })),
  listerCommentaires: (scenarioId: number) => request<Commentaire[]>(`/scenarios/${scenarioId}/commentaires`),
  creerCommentaire: (scenarioId: number, texte: string, elementId: number | null, parentId: number | null = null) =>
    request<Commentaire>(
      `/scenarios/${scenarioId}/commentaires`,
      post({ texte, element_id: elementId, parent_id: parentId }),
    ),
  marquerCommentaire: (commentaireId: number, traite: boolean) =>
    request<Commentaire>(`/commentaires/${commentaireId}`, put({ traite })),
  marquerCommentairesLus: (scenarioId: number, ids: number[]) =>
    request<void>(`/scenarios/${scenarioId}/commentaires/lus`, post({ ids })),
  supprimerCommentaire: (commentaireId: number) =>
    request<void>(`/commentaires/${commentaireId}`, { method: 'DELETE' }),
  modifierAnnotation: (annotationId: number, data: AnnotationUpdate) =>
    request<Annotation>(`/annotations/${annotationId}`, put(data)),
  supprimerAnnotation: (annotationId: number) =>
    request<void>(`/annotations/${annotationId}`, { method: 'DELETE' }),
  restaurerAnnotation: (scenarioId: number, annotation: Annotation) =>
    request<Annotation>(`/scenarios/${scenarioId}/annotations/restore`, post(annotation)),

  creerFlux: (scenarioId: number, data: FluxCreate) =>
    request<FluxScenario>(`/scenarios/${scenarioId}/flux`, post(data)),
  modifierFlux: (fluxId: number, data: FluxUpdate) =>
    request<FluxScenario>(`/flux/${fluxId}`, put(data)),
  supprimerFlux: (fluxId: number) => request<void>(`/flux/${fluxId}`, { method: 'DELETE' }),
  restaurerFlux: (scenarioId: number, flux: FluxScenario) =>
    request<FluxScenario>(`/scenarios/${scenarioId}/flux/restore`, post(flux)),

  listerSignalements: (scenarioId: number) =>
    request<SignalementScenario[]>(`/scenarios/${scenarioId}/signalements`),
  resoudreSignalement: (signalementId: number, action: 'appliquer' | 'ignorer', solution?: SolutionChevauchement) =>
    request<SignalementScenario>(`/signalements/${signalementId}/resoudre`, post({ action, solution })),

  indicateurs: (scenarioId: number, sequence: number) =>
    request<Indicateurs>(`/scenarios/${scenarioId}/indicateurs`, post({ sequence })),
  noterScenario: (scenarioId: number) =>
    request<Notation>(`/scenarios/${scenarioId}/notation`, { method: 'POST' }),
  listerNotations: (scenarioId: number) =>
    request<Notation[]>(`/scenarios/${scenarioId}/notations`),

  // Ressources liées par l'ERP (résumé en cache ; détail à la demande).
  ressourcesLiees: (scenarioId: number, rafraichir = false) =>
    request<RessourcesScenario>(`/scenarios/${scenarioId}/ressources-liees${rafraichir ? '?rafraichir=true' : ''}`),
  detailRessource: (scenarioId: number, ressourceId: string) =>
    request<DetailRessource>(
      `/scenarios/${scenarioId}/ressources-liees/detail?ressource_id=${encodeURIComponent(ressourceId)}`,
    ),
  // Livraison d'une version à l'ERP (étapes fournies par l'ERP).
  etapesLivraison: (scenarioId: number) =>
    request<EtapeLivraison[]>(`/scenarios/${scenarioId}/livraisons/etapes`),
  livrer: (scenarioId: number, data: LivraisonCreate) =>
    request<LivraisonResultat>(`/scenarios/${scenarioId}/livraisons`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  geocoder: (q: string) => request<ResultatGeocodage[]>(`/geocode?q=${encodeURIComponent(q)}`),
}
