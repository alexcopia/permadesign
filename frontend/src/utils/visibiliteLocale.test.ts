import { describe, expect, it } from 'vitest'
import type { ScenarioDetail } from '../api/client'
import { appliquerVisibiliteLocale } from './visibiliteLocale'

const scenario = {
  elements: [
    { id: 1, visible: true },
    { id: 2, visible: false },
  ],
  flux: [{ id: 1, visible: true }],
  annotations: [{ id: 1, visible: true }],
} as unknown as ScenarioDetail

describe('appliquerVisibiliteLocale', () => {
  it('rend le scénario tel quel sans visibilité locale', () => {
    expect(appliquerVisibiliteLocale(scenario, {})).toBe(scenario)
  })

  it('applique la visibilité locale par type, sans toucher au reste', () => {
    const r = appliquerVisibiliteLocale(scenario, { 'e:1': false, 'e:2': true, 'f:1': false })
    expect(r.elements.map((e) => e.visible)).toEqual([false, true])
    expect(r.flux[0].visible).toBe(false)
    expect(r.annotations[0]).toBe(scenario.annotations[0])
    expect(scenario.elements[0].visible).toBe(true)
  })
})
