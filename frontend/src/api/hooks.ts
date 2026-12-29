import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'

import {
  api,
  ErreurApi,
  type AnnotationUpdate,
  type ClimatSaisie,
  type Commentaire,
  type ElementCreate,
  type ElementUpdate,
  type FluxCreate,
  type FluxUpdate,
  type LimitesUpdate,
  type LivraisonCreate,
  type MotDePasseUpdate,
  type PedologieSaisie,
  type PrecipitationsSaisie,
  type ProfilUpdate,
  type RegisterRequest,
  type ScenarioCreate,
  type ScenarioDetail,
  type ScenarioUpdate,
  type SolutionChevauchement,
  type TerrainCreate,
  type TerrainUpdate,
  type VersionCreate,
} from './client'
import { attendreRelecture, elementEnCache, retenirSaisie } from '../state/saisiesEnCours'
import { useUIStore } from '../state/uiStore'
import { type EtatCommentairesElement, etatsCommentairesParElement } from '../utils/commentaires'
import { ZONE_SOL } from '../utils/sols'
import { estVisiteur, getToken, setToken } from './token'

// --- Authentification & profil ---

export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: api.moi,
    enabled: getToken() !== null && !estVisiteur(),
    retry: false,
    staleTime: Infinity,
  })
}

// Peut exporter vers l'ERP (droit accordé par un administrateur, vérifié par le serveur).
export function useEstDesigner(): boolean {
  return useMe().data?.est_designer ?? false
}

export function useLogin() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ email, motDePasse }: { email: string; motDePasse: string }) =>
      api.login(email, motDePasse),
    onSuccess: (rep) => {
      setToken(rep.token)
      queryClient.setQueryData(['me'], rep.user)
    },
  })
}

export function useRegister() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: RegisterRequest) => api.register(data),
    onSuccess: (rep) => {
      setToken(rep.token)
      queryClient.setQueryData(['me'], rep.user)
    },
  })
}

export function useLogout() {
  const queryClient = useQueryClient()
  return () => {
    setToken(null)
    queryClient.clear()
  }
}

export function useMajProfil() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: ProfilUpdate) => api.majProfil(data),
    onSuccess: (user) => queryClient.setQueryData(['me'], user),
  })
}

export function useChangerMotDePasse() {
  return useMutation({
    mutationFn: (data: MotDePasseUpdate) => api.changerMotDePasse(data),
    // Les jetons antérieurs sont révoqués : la session continue avec le nouveau.
    onSuccess: (rep) => setToken(rep.token),
  })
}

// --- Partage & verrou d'édition ---

export function useEtatVerrou(scenarioId: number, enabled: boolean) {
  return useQuery({
    queryKey: ['verrou', scenarioId],
    queryFn: () => api.etatVerrou(scenarioId),
    enabled,
    refetchInterval: 6000,
    staleTime: 0,
  })
}

// Jetons des applications externes autorisées à synchroniser le scénario.
export function useJetonsIntegration(scenarioId: number) {
  return useQuery({
    queryKey: ['integrations', scenarioId],
    queryFn: () => api.listerJetonsIntegration(scenarioId),
  })
}

export function useCreerJetonIntegration(scenarioId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (nom: string) => api.creerJetonIntegration(scenarioId, nom),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['integrations', scenarioId] }),
  })
}

export function useRevoquerJetonIntegration(scenarioId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (jetonId: number) => api.revoquerJetonIntegration(scenarioId, jetonId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['integrations', scenarioId] }),
  })
}

export function usePartages(scenarioId: number, enabled: boolean) {
  return useQuery({
    queryKey: ['partages', scenarioId],
    queryFn: () => api.listerPartages(scenarioId),
    enabled,
  })
}

export function useDefinirVisibilite(scenarioId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (visibilite: 'prive' | 'public') => api.definirVisibilite(scenarioId, visibilite),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['scenarios', scenarioId] }),
  })
}

export function useAjouterPartage(scenarioId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ email, role }: { email: string; role: 'viewer' | 'editor' }) =>
      api.ajouterPartage(scenarioId, email, role),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['partages', scenarioId] }),
  })
}

export function useRetirerPartage(scenarioId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (userId: number) => api.retirerPartage(scenarioId, userId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['partages', scenarioId] }),
  })
}

export function useTerrains() {
  return useQuery({ queryKey: ['terrains'], queryFn: api.listerTerrains })
}

export function useTerrain(terrainId: number, actif = true) {
  return useQuery({
    queryKey: ['terrains', terrainId],
    queryFn: () => api.obtenirTerrain(terrainId),
    enabled: actif,
  })
}

// --- Territoires (spec 15) ---

export function useCandidats(territoireId: number, actif = true) {
  return useQuery({
    queryKey: ['terrains', territoireId, 'candidats'],
    queryFn: () => api.listerCandidats(territoireId),
    enabled: actif,
    staleTime: 0, // un terrain a pu être créé, ou ses limites déplacées
  })
}

// Terrains entrés ou sortis d'un territoire : ses cartes et leurs fiches changent.
function useInvalidationIntegration() {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['terrains'] })
    void queryClient.invalidateQueries({ queryKey: ['scenarios'] })
  }
}

export function useIntegrerTerrains(territoireId: number) {
  const invalider = useInvalidationIntegration()
  return useMutation({
    // Ajouts et retraits demandés ensemble.
    mutationFn: async ({ ajouter, retirer }: { ajouter: number[]; retirer: number[] }) => {
      for (const id of retirer) await api.retirerTerrain(territoireId, id)
      if (ajouter.length > 0) await api.integrerTerrains(territoireId, ajouter)
    },
    onSettled: invalider,
  })
}

export function useRetirerDuTerritoire(terrainId: number) {
  const invalider = useInvalidationIntegration()
  return useMutation({
    mutationFn: (territoireId: number) => api.retirerTerrain(territoireId, terrainId),
    onSettled: invalider,
  })
}

export function useTerritoiresDuTerrain(terrainId: number, actif = true) {
  return useQuery({
    queryKey: ['terrains', terrainId, 'territoires'],
    queryFn: () => api.territoiresDuTerrain(terrainId),
    enabled: actif,
  })
}

// Éléments d'autres cartes, en lecture seule. Modifiés ailleurs : relus à chaque ouverture.
export function useElementsAssocies(terrainId: number, actif: boolean) {
  return useQuery({
    queryKey: ['terrains', terrainId, 'associes'],
    queryFn: () => api.elementsAssocies(terrainId),
    enabled: actif,
    staleTime: 0,
  })
}

// Zone climatique du terrain (dépend de l'ancrage et du relief → sous la clé du terrain).
export function useClimat(terrainId: number) {
  return useQuery({
    queryKey: ['terrains', terrainId, 'climat'],
    queryFn: () => api.obtenirClimat(terrainId),
    enabled: terrainId > 0,
    staleTime: Infinity,
  })
}

// Pédologie du terrain (Unité Typologique de Sol), en cache côté serveur.
export function usePedologie(terrainId: number) {
  return useQuery({
    queryKey: ['terrains', terrainId, 'pedologie'],
    queryFn: () => api.obtenirPedologie(terrainId),
    enabled: terrainId > 0,
    staleTime: Infinity,
  })
}

// Saisie manuelle (prime sur l'estimation) ou retour à l'estimation du
// climat / de la pédologie du terrain (propriétaire).
export function useSaisirClimat(terrainId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: ClimatSaisie | null) =>
      data ? api.saisirClimat(terrainId, data) : api.reestimerClimat(terrainId),
    onSuccess: (c) => {
      qc.setQueryData(['terrains', terrainId, 'climat'], c)
      // Estimées, les pluies mensuelles en découlent.
      return qc.invalidateQueries({ queryKey: ['terrains', terrainId, 'precipitations'] })
    },
  })
}

// Cumuls mensuels de pluie du terrain, estimés ou saisis.
export function usePrecipitations(terrainId: number) {
  return useQuery({
    queryKey: ['terrains', terrainId, 'precipitations'],
    queryFn: () => api.obtenirPrecipitations(terrainId),
    enabled: terrainId > 0,
    staleTime: Infinity,
  })
}

export function useSaisirPrecipitations(terrainId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: PrecipitationsSaisie | null) =>
      data ? api.saisirPrecipitations(terrainId, data) : api.reestimerPrecipitations(terrainId),
    onSuccess: (p) => {
      qc.setQueryData(['terrains', terrainId, 'precipitations'], p)
      // Saisies, elles donnent la pluie annuelle du climat.
      return qc.invalidateQueries({ queryKey: ['terrains', terrainId, 'climat'] })
    },
  })
}

export function useSaisirPedologie(terrainId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: PedologieSaisie | null) =>
      data ? api.saisirPedologie(terrainId, data) : api.reestimerPedologie(terrainId),
    onSuccess: (p) => qc.setQueryData(['terrains', terrainId, 'pedologie'], p),
  })
}

// Relief réel (MNT) du terrain ; null tant qu'il n'est pas importé.
export function useRelief(terrainId: number) {
  return useQuery({
    queryKey: ['terrains', terrainId, 'relief'],
    queryFn: () => api.obtenirRelief(terrainId),
    enabled: terrainId > 0,
    staleTime: Infinity,
  })
}

// Modelé du terrain du scénario (ouvrages : déblai / remblai). Sous la clé du
// scénario : rafraîchi avec lui à chaque modification d'élément.
export function useModeleTerrain(scenarioId: number, actif = true) {
  return useQuery({
    queryKey: ['scenarios', scenarioId, 'modele-terrain'],
    queryFn: () => api.obtenirModeleTerrain(scenarioId),
    enabled: actif && scenarioId > 0,
  })
}

// Dimensionnement des baissières. Sous la clé du scénario, comme le modelé ; relu à
// chaque ouverture de fiche (la pluie et le sol du terrain ont pu changer).
export function useHydraulique(scenario: ScenarioDetail) {
  return useQuery({
    queryKey: ['scenarios', scenario.id, 'hydraulique'],
    queryFn: () => api.obtenirHydraulique(scenario.id),
    enabled: scenario.version_consultee == null,
    placeholderData: keepPreviousData,
  })
}

// Limites du terrain (contour, déplacement d'ensemble) : propriétaire seul.
// Le relief est réimporté côté serveur → tout le cache du terrain est périmé.
export function useModifierLimites(terrainId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: LimitesUpdate) => api.modifierLimites(terrainId, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['terrains'] }),
  })
}

// Importe (ou réimporte) le relief réel depuis l'IGN.
export function useImporterRelief(terrainId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => api.importerRelief(terrainId),
    // Relief et climat (affiné par l'altitude) du terrain.
    onSuccess: () => qc.invalidateQueries({ queryKey: ['terrains', terrainId] }),
  })
}

export function useCatalogue() {
  return useQuery({ queryKey: ['catalogue'], queryFn: api.obtenirCatalogue, staleTime: Infinity })
}

export function useTypesFlux() {
  return useQuery({ queryKey: ['types-flux'], queryFn: api.listerTypesFlux, staleTime: Infinity })
}

export function useGuildesModeles(zone: number | null) {
  return useQuery({
    queryKey: ['referentiel-guildes', zone],
    queryFn: () => api.rechercherGuildes(zone),
  })
}

export function useScenarios(terrainId: number) {
  return useQuery({
    queryKey: ['terrains', terrainId, 'scenarios'],
    queryFn: () => api.listerScenarios(terrainId),
  })
}

export function useScenario(scenarioId: number, actif = true) {
  return useQuery({
    queryKey: ['scenarios', scenarioId],
    queryFn: () => api.obtenirScenario(scenarioId),
    enabled: actif,
  })
}

// Scénario à une version donnée : instantané immuable, jamais périmé.
export function useScenarioVersion(scenarioId: number, versionId: number | null) {
  return useQuery({
    queryKey: ['scenarios', scenarioId, 'versions', versionId, 'scenario'],
    queryFn: () => api.obtenirScenarioVersion(scenarioId, versionId!),
    enabled: versionId !== null,
    staleTime: Infinity,
    // Un refus ne change pas en insistant.
    retry: (essais, e) => !(e instanceof ErreurApi && e.statut < 500) && essais < 3,
  })
}

export function useSignalements(scenarioId: number) {
  return useQuery({
    queryKey: ['scenarios', scenarioId, 'signalements'],
    queryFn: () => api.listerSignalements(scenarioId),
  })
}

export function useNotations(scenarioId: number) {
  return useQuery({
    queryKey: ['scenarios', scenarioId, 'notations'],
    queryFn: () => api.listerNotations(scenarioId),
  })
}

function useInvalidationScenario(scenarioId: number) {
  const queryClient = useQueryClient()
  return () => {
    queryClient.invalidateQueries({ queryKey: ['scenarios', scenarioId] })
  }
}

export function useCreerTerrain() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: TerrainCreate) => api.creerTerrain(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['terrains'] }),
  })
}

export function useModifierTerrain(terrainId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: TerrainUpdate) => api.modifierTerrain(terrainId, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['terrains'] }),
  })
}

export function useCreerScenario(terrainId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: ScenarioCreate) => api.creerScenario(terrainId, data),
    onSuccess: (_cree, data) => {
      queryClient.invalidateQueries({ queryKey: ['terrains', terrainId, 'scenarios'] })
      // Dérivation : instantané pris d'office sur le scénario de départ.
      if (data.depuis_scenario_id) {
        queryClient.invalidateQueries({ queryKey: ['scenarios', data.depuis_scenario_id] })
      }
    },
  })
}

// Nom et description d'un scénario.
export function useModifierScenario(scenarioId: number, terrainId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: ScenarioUpdate) => api.modifierScenario(scenarioId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['terrains', terrainId, 'scenarios'] })
      queryClient.invalidateQueries({ queryKey: ['scenarios', scenarioId] })
    },
  })
}

// Versions d'un scénario (sous sa clé : rafraîchies avec lui).
export function useVersions(scenarioId: number) {
  return useQuery({
    queryKey: ['scenarios', scenarioId, 'versions'],
    queryFn: () => api.listerVersions(scenarioId),
  })
}

export function usePropositionVersion(scenarioId: number) {
  return useQuery({
    queryKey: ['scenarios', scenarioId, 'versions', 'proposition'],
    queryFn: () => api.propositionVersion(scenarioId),
  })
}

export function useCreerVersion(scenarioId: number, terrainId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: VersionCreate) => api.creerVersion(scenarioId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['scenarios', scenarioId] })
      queryClient.invalidateQueries({ queryKey: ['terrains', terrainId, 'scenarios'] })
    },
  })
}

// Ressources que l'ERP rattache aux éléments (spec 10.5) : résumé servi depuis
// le cache du serveur (rafraîchi s'il date) ; `rafraichir` force l'appel à l'ERP.
export function useRessourcesLiees(scenarioId: number) {
  return useQuery({
    queryKey: ['scenarios', scenarioId, 'ressources-liees'],
    queryFn: () => api.ressourcesLiees(scenarioId),
    enabled: !estVisiteur(),
    staleTime: 60_000,
  })
}

export function useRafraichirRessources(scenarioId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api.ressourcesLiees(scenarioId, true),
    onSuccess: (data) => queryClient.setQueryData(['scenarios', scenarioId, 'ressources-liees'], data),
  })
}

// Éléments du scénario auxquels l'ERP rattache au moins une ressource
// (pastille sur le plan, en 2D et en 3D).
// Vide quand l'utilisateur a masqué les pastilles.
export function useElementsAvecRessources(scenario: ScenarioDetail): Set<number> {
  const { data } = useRessourcesLiees(scenario.id)
  const afficher = useUIStore((s) => s.afficherRessources)
  return useMemo(
    () =>
      new Set(
        afficher
          ? scenario.elements
              .filter((e) => e.reference_externe && (data?.par_reference[e.reference_externe]?.length ?? 0) > 0)
              .map((e) => e.id)
          : [],
      ),
    [data, scenario.elements, afficher],
  )
}

// Détail d'une ressource, demandé à l'ERP à l'ouverture (jamais stocké).
export function useDetailRessource(scenarioId: number, ressourceId: string | null) {
  return useQuery({
    queryKey: ['scenarios', scenarioId, 'ressources-liees', 'detail', ressourceId],
    queryFn: () => api.detailRessource(scenarioId, ressourceId!),
    enabled: ressourceId !== null,
    retry: false,
  })
}

// Étapes de livraison proposées par l'ERP (maître du processus).
export function useHabitatsErp() {
  return useQuery({ queryKey: ['livraisons', 'habitats'], queryFn: api.habitatsErp, staleTime: 60_000, retry: false })
}

// Livre une version à l'ERP (l'état actuel par défaut ; une version peut être
// prise d'office, les références ERP attribuées changent le scénario).
export function useLivrer(scenarioId: number, terrainId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: LivraisonCreate) => api.livrer(scenarioId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['scenarios', scenarioId] })
      queryClient.invalidateQueries({ queryKey: ['terrains', terrainId, 'scenarios'] })
    },
  })
}

// Désigne le scénario de référence du terrain (propriétaire du terrain).
export function useDefinirScenarioReference() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (scenarioId: number) => api.definirScenarioReference(scenarioId),
    onSuccess: (scenario) => {
      queryClient.invalidateQueries({ queryKey: ['terrains', scenario.terrain_id, 'scenarios'] })
      queryClient.invalidateQueries({ queryKey: ['scenarios'] })
    },
  })
}

export function useCreerElement({ id, terrain_id }: Pick<ScenarioDetail, 'id' | 'terrain_id'>) {
  const invalider = useInvalidationScenario(id)
  return useMutation({
    mutationFn: (data: ElementCreate) =>
      data.type_catalogue === ZONE_SOL ? api.creerZoneSol(terrain_id, data) : api.creerElement(id, data),
    onSuccess: invalider,
  })
}

export function useModifierElement(scenarioId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ elementId, data }: { elementId: number; data: ElementUpdate }) =>
      api.modifierElement(elementId, data),
    // La fiche montre la valeur saisie jusqu'à la fin du recalcul qu'elle entraîne.
    onMutate: ({ elementId, data }) => ({
      oublier: retenirSaisie(elementEnCache(queryClient, scenarioId, elementId), elementId, data),
    }),
    onSettled: (_resultat, _erreur, _variables, contexte) => {
      if (contexte) void attendreRelecture(queryClient, scenarioId).finally(contexte.oublier)
    },
    onSuccess: (elementMisAJour) => {
      // Réinjecte l'élément retourné avant l'invalidation pour éviter tout
      // retour visuel à l'ancienne position au relâchement d'un drag.
      queryClient.setQueryData<ScenarioDetail>(['scenarios', scenarioId], (ancien) =>
        ancien
          ? {
              ...ancien,
              elements: ancien.elements.map((e) =>
                e.id === elementMisAJour.id ? elementMisAJour : e,
              ),
            }
          : ancien,
      )
      queryClient.invalidateQueries({ queryKey: ['scenarios', scenarioId] })
    },
  })
}

export function useRegrouperElements(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: ({ elementIds, nom }: { elementIds: number[]; nom: string }) =>
      api.regrouperElements(scenarioId, elementIds, nom),
    onSuccess: invalider,
  })
}

export function useCreerFlux(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: (data: FluxCreate) => api.creerFlux(scenarioId, data),
    onSuccess: invalider,
  })
}

export function useModifierFlux(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: ({ fluxId, data }: { fluxId: number; data: FluxUpdate }) =>
      api.modifierFlux(fluxId, data),
    onSuccess: invalider,
  })
}

export function useSupprimerFlux(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: (fluxId: number) => api.supprimerFlux(fluxId),
    onSuccess: invalider,
  })
}

export function useCreerPerspective(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: (nom: string) => api.creerPerspective(scenarioId, nom),
    onSuccess: invalider,
  })
}

export function useRenommerPerspective(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: ({ perspectiveId, nom }: { perspectiveId: number; nom: string }) =>
      api.renommerPerspective(perspectiveId, nom),
    onSuccess: invalider,
  })
}

export function useSupprimerPerspective(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: (perspectiveId: number) => api.supprimerPerspective(perspectiveId),
    onSuccess: invalider,
  })
}

export function useAjouterElementPerspective(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: ({ perspectiveId, elementId }: { perspectiveId: number; elementId: number }) =>
      api.ajouterElementPerspective(perspectiveId, elementId),
    onSuccess: invalider,
  })
}

export function useRetirerElementPerspective(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: ({ perspectiveId, elementId }: { perspectiveId: number; elementId: number }) =>
      api.retirerElementPerspective(perspectiveId, elementId),
    onSuccess: invalider,
  })
}

export function useCreerAnnotation(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: ({ elementId, texte }: { elementId: number; texte?: string }) =>
      api.creerAnnotation(scenarioId, elementId, texte),
    onSuccess: invalider,
  })
}

export function useModifierAnnotation(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: ({ annotationId, data }: { annotationId: number; data: AnnotationUpdate }) =>
      api.modifierAnnotation(annotationId, data),
    onSuccess: invalider,
  })
}

export function useSupprimerAnnotation(scenarioId: number) {
  const invalider = useInvalidationScenario(scenarioId)
  return useMutation({
    mutationFn: (annotationId: number) => api.supprimerAnnotation(annotationId),
    onSuccess: invalider,
  })
}

export function useResoudreSignalement(scenarioId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (choix: { id: number; action: 'appliquer' | 'ignorer'; solution?: SolutionChevauchement }) =>
      api.resoudreSignalement(choix.id, choix.action, choix.solution),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['scenarios', scenarioId] }),
  })
}

// --- Commentaires (lecteurs → designers ; hors conception) -------------------

const cleCommentaires = (scenarioId: number) => ['scenarios', scenarioId, 'commentaires']

// Relu périodiquement : les commentaires des autres arrivent (notification
// des non-lus) sans recharger la page.
export function useCommentaires(scenarioId: number, actif = true) {
  return useQuery({
    queryKey: cleCommentaires(scenarioId),
    queryFn: () => api.listerCommentaires(scenarioId),
    enabled: actif,
    refetchInterval: 30_000,
  })
}

// Marque lus (pour l'utilisateur courant) : mise à jour immédiate du cache.
export function useMarquerCommentairesLus(scenarioId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (ids: number[]) => api.marquerCommentairesLus(scenarioId, ids),
    onMutate: (ids: number[]) => {
      const lus = new Set(ids)
      queryClient.setQueryData<Commentaire[]>(cleCommentaires(scenarioId), (avant) =>
        avant?.map((c) => (lus.has(c.id) ? { ...c, lu: true } : c)),
      )
    },
  })
}

// État des commentaires par élément (icônes du plan) : 'non_lu' s'il en a au
// moins un non lu, sinon 'lu'. Vide si l'utilisateur a masqué les icônes, ou
// en consultation d'une version (les commentaires visent le scénario vivant).
export function useEtatCommentairesElements(scenario: ScenarioDetail): Map<number, EtatCommentairesElement> {
  const actif = scenario.version_consultee == null
  const { data } = useCommentaires(scenario.id, actif)
  const afficher = useUIStore((s) => s.afficherCommentaires)
  return useMemo(
    () => (afficher && actif ? etatsCommentairesParElement(data ?? []) : new Map()),
    [data, afficher, actif],
  )
}

export function useCreerCommentaire(scenarioId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      texte,
      elementId,
      parentId = null,
    }: {
      texte: string
      elementId: number | null
      // Réponse à un commentaire (fil de discussion).
      parentId?: number | null
    }) => api.creerCommentaire(scenarioId, texte, elementId, parentId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: cleCommentaires(scenarioId) }),
  })
}

export function useMarquerCommentaire(scenarioId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ commentaireId, traite }: { commentaireId: number; traite: boolean }) =>
      api.marquerCommentaire(commentaireId, traite),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: cleCommentaires(scenarioId) }),
  })
}

export function useSupprimerCommentaire(scenarioId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (commentaireId: number) => api.supprimerCommentaire(commentaireId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: cleCommentaires(scenarioId) }),
  })
}
