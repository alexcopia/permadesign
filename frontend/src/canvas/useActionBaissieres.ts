// Action « Régénérer les baissières » du menu contextuel, sur une zone de
// baissières ou sur l'une de ses baissières.

import type { ElementScenario, ScenarioDetail } from '../api/client'
import { useRetracerBaissieres } from '../state/generationBaissieres'
import { useRetraceEnCours } from '../state/saisiesEnCours'
import { ZONE_BAISSIERES } from '../utils/baissieres'
import type { ActionRelief } from './useActionRelief'

export function useActionBaissieres(
  element: ElementScenario | undefined,
  scenario: ScenarioDetail,
  raisonLecture: string | null,
): ActionRelief | null {
  const { mutate } = useRetracerBaissieres(scenario)
  const zone =
    element?.type_catalogue === ZONE_BAISSIERES
      ? element
      : scenario.elements.find((e) => e.id === element?.parent_id && e.type_catalogue === ZONE_BAISSIERES)
  const enCours = useRetraceEnCours(zone?.id)
  if (!zone) return null
  return {
    libelle: 'Régénérer les baissières',
    description: 'Retrace toutes les baissières de la zone sur le relief actuel, terrassements compris',
    raison: raisonLecture ?? (enCours ? 'Tracé en cours' : null),
    executer: () => mutate({ zone }),
  }
}
