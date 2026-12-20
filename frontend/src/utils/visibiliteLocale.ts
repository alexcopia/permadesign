import type { ScenarioDetail } from '../api/client'

// Visibilité « de consultation » : en lecture (sans tenir le stylo), masquer /
// afficher ne modifie pas le scénario ; on garde un état local, par-dessus la
// visibilité enregistrée. Clés : e:<id> (élément), f:<id> (flux), a:<id>
// (annotation).
export type VisibiliteLocale = Record<string, boolean>

export const cleElement = (id: number) => `e:${id}`
export const cleFlux = (id: number) => `f:${id}`
export const cleAnnotation = (id: number) => `a:${id}`

// Scénario tel qu'affiché : visibilité locale appliquée (même objet si rien à appliquer).
export function appliquerVisibiliteLocale(
  scenario: ScenarioDetail,
  locale: VisibiliteLocale,
): ScenarioDetail {
  if (Object.keys(locale).length === 0) return scenario
  const vis = <T extends { id: number; visible: boolean }>(o: T, cle: string): T =>
    cle in locale && locale[cle] !== o.visible ? { ...o, visible: locale[cle] } : o
  return {
    ...scenario,
    elements: scenario.elements.map((e) => vis(e, cleElement(e.id))),
    flux: scenario.flux.map((f) => vis(f, cleFlux(f.id))),
    annotations: scenario.annotations.map((a) => vis(a, cleAnnotation(a.id))),
  }
}
