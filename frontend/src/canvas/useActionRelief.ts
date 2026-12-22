// Action « relief » du menu contextuel, selon l'élément visé : recaler un
// ruisseau là où le relief est le plus bas, ou tracer l'écoulement d'une source.
// Relief du design : relief initial + modelé des ouvrages (baissières, mares…),
// chargés à l'ouverture du menu sur l'un de ces éléments.

import type { ElementScenario, ReliefTerrain, ScenarioDetail, Terrain } from '../api/client'
import { useModeleTerrain, useRelief, useTerrain } from '../api/hooks'
import { useUIStore } from '../state/uiStore'
import { adapterAuRelief, type Ouvrage, tracerEcoulement } from '../utils/ecoulement'
import { raisonPlan } from '../utils/messageEdition'
import { calculerEmprise, contourParcelle, sommetsSol } from './emprise'
import { pointReference, pointsAffichage } from './geometrieUtils'
import type { ActionsCanvas } from './useActionsCanvas'

export interface ActionRelief {
  libelle: string
  description: string
  // Pourquoi l'action est impossible ; null si elle est disponible.
  raison: string | null
  executer: () => void
}

async function creerEcoulement(
  source: ElementScenario,
  relief: ReliefTerrain,
  ouvrages: Ouvrage[],
  terrain: Terrain,
  actions: ActionsCanvas,
) {
  const { afficherBulle, setSelection } = useUIStore.getState()
  const point = pointReference(source.geometrie)
  const contour = contourParcelle(terrain.contour)
  const ecoulement = tracerEcoulement(
    point,
    relief,
    ouvrages,
    terrain,
    sommetsSol(contour, calculerEmprise(contour)),
  )
  if (!ecoulement) {
    afficherBulle('Aucun écoulement : l’eau ne peut pas quitter la source', point)
    return
  }
  const cree = await actions.creer(
    {
      type_catalogue: 'ruisseau',
      primitive_geometrique: 'ligne',
      geometrie: { type: 'ligne', points: ecoulement.trace, mode: 'courbe' },
    },
    'Écoulement de la source',
  )
  setSelection([cree.id])
  if (ecoulement.fin === 'cuvette') {
    const [x, y] = ecoulement.trace[ecoulement.trace.length - 1]
    afficherBulle('L’écoulement s’arrête ici, dans une cuvette', { x, y })
  }
}

async function adapterRuisseau(
  ruisseau: ElementScenario,
  relief: ReliefTerrain,
  ouvrages: Ouvrage[],
  terrain: Terrain,
  actions: ActionsCanvas,
) {
  const { geometrie } = ruisseau
  if (geometrie.type !== 'ligne') return
  const points = adapterAuRelief(
    pointsAffichage(geometrie),
    relief,
    ouvrages,
    terrain,
    geometrie.mode ?? 'angulaire',
  )
  if (!points) {
    useUIStore
      .getState()
      .afficherBulle('Tracé trop court, ou hors du relief importé', pointReference(geometrie))
    return
  }
  await actions.validerGeometrie(ruisseau.id, geometrie, { ...geometrie, points }, 'Adaptation au relief')
}

export function useActionRelief(
  element: ElementScenario | undefined,
  scenario: ScenarioDetail,
  actions: ActionsCanvas,
  raisonLecture: string | null,
): ActionRelief | null {
  const estSource = element?.type_catalogue === 'source'
  const estRuisseau = element?.type_catalogue === 'ruisseau' && element.geometrie.type === 'ligne'
  const concerne = estSource || estRuisseau
  const vueTerrain = useUIStore((s) => s.vueGeometrie) === 'terrain'
  const { data: terrain } = useTerrain(scenario.terrain_id)
  const { data: relief, isError } = useRelief(concerne ? scenario.terrain_id : 0)
  const {
    data: modele,
    isError: modeleEnErreur,
    isFetching: modeleEnCours,
  } = useModeleTerrain(scenario.id, concerne)
  // Pas de modelé d'avant la dernière modification : l'eau suivrait un ouvrage
  // déplacé ou supprimé.
  const ouvrages = modeleEnCours
    ? undefined
    : modele?.patchs.map((patch) => ({
        ...patch,
        conduitEau:
          scenario.elements.find((e) => e.id === patch.element_id)?.type_catalogue !== 'terrassement',
      }))
  if (!element || !concerne) return null

  // Pas une action à la souris : possible à tous les zooms. En vue terrain, en
  // revanche, le tracé modifié (l'esquisse) ne serait pas celui affiché.
  const raison =
    raisonLecture ??
    raisonPlan({ vueTerrain, tropLoin: false }, estSource ? 'créer l’écoulement' : 'adapter le tracé') ??
    (relief === null
      ? 'Relief non importé : importez-le depuis la vue 3D.'
      : isError || modeleEnErreur
        ? 'Relief indisponible pour le moment.'
        : relief && ouvrages && terrain
          ? null
          : 'Chargement du relief…')
  const agir = estSource ? creerEcoulement : adapterRuisseau
  return {
    libelle: estSource ? "Créer l'écoulement" : 'Adapter au relief',
    description: estSource
      ? 'Trace un ruisseau depuis la source, en suivant la pente du terrain et les ouvrages (baissières, fossés…)'
      : 'Recale le tracé, à proximité, là où le relief est le plus bas, ouvrages compris',
    raison,
    executer: () => {
      if (!relief || !ouvrages || !terrain) return
      agir(element, relief, ouvrages, terrain, actions).catch(() =>
        useUIStore
          .getState()
          .afficherBulle('Échec de l’enregistrement, réessayez', pointReference(element.geometrie)),
      )
    },
  }
}
