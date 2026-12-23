import { describe, expect, it } from 'vitest'

import { RAISON_SOL } from './sols'
import { type ContexteEdition, messageEditionElement, raisonLecture, raisonPlan, refusDeplacement } from './messageEdition'

const EN_EDITION: ContexteEdition = {
  versionConsultee: false,
  enDesign: true,
  peutDemander: true,
  estProprietaire: true,
  editeurActif: null,
  vueTerrain: false,
  tropLoin: false,
}
const message = (c: Partial<ContexteEdition>) => messageEditionElement({ ...EN_EDITION, ...c })

describe('messageEditionElement', () => {
  it('rien à signaler en édition, zoom suffisant', () => {
    expect(message({})).toBeNull()
  })

  it('en édition mais trop loin : zoomer, sans parler de lecture seule', () => {
    expect(message({ tropLoin: true })).toMatch(/^Champs modifiables\. Zoomez/)
  })

  it('une zone, de loin, ne se déplace pas mais se remodèle', () => {
    expect(message({ tropLoin: true, zone: true })).toBe(
      'Champs modifiables. Zoomez pour déplacer la zone sur le plan.',
    )
    expect(message({ vueTerrain: true, tropLoin: true, zone: true })).toMatch(/remodeler/)
  })

  it('en édition mais en vue terrain : repasser en esquisse, même de loin', () => {
    expect(message({ vueTerrain: true, tropLoin: true })).toMatch(/^Champs modifiables\. Repassez en vue « esquisse »/)
  })

  it('sans le stylo : passer en édition, quel que soit le zoom', () => {
    for (const tropLoin of [false, true]) {
      const m = message({ enDesign: false, tropLoin })
      expect(m).toMatch(/^Lecture seule : passez en mode édition/)
      expect(m).not.toMatch(/Zoomez/)
    }
  })

  it('stylo tenu par un autre : préempter si propriétaire, sinon attendre', () => {
    const autre = { enDesign: false, editeurActif: 'Camille' }
    expect(message(autre)).toMatch(/Camille édite.*« Préempter »/)
    expect(message({ protection: RAISON_SOL })).toMatch(/seul son propriétaire/)
    expect(message({ ...autre, estProprietaire: false })).toMatch(/Camille édite.*Attendez/)
  })

  it('sans droit d’édition : ne propose pas d’éditer', () => {
    const m = message({ enDesign: false, peutDemander: false, estProprietaire: false })
    expect(m).toMatch(/pas les droits/)
    expect(m).not.toMatch(/« Éditer »/)
  })

  it('version consultée : lecture seule, sans commentaire possible', () => {
    expect(message({ versionConsultee: true, enDesign: false, peutDemander: false })).toBe(
      'Version consultée : lecture seule.',
    )
  })
})

describe('refusDeplacement (bulle)', () => {
  const loin = { ...EN_EDITION, tropLoin: true }

  it('trop loin, stylo tenu : déplacement refusé', () => {
    expect(refusDeplacement(loin)).toBe('Déplacement impossible à cette distance')
  })

  it('se tait quand la distance n’est pas en cause', () => {
    expect(refusDeplacement(EN_EDITION)).toBeNull()
    expect(refusDeplacement({ ...loin, enDesign: false })).toBeNull()
    expect(refusDeplacement({ ...loin, vueTerrain: true })).toBeNull()
  })
})

describe('raisons séparées (menu contextuel)', () => {
  it('avec le stylo, ni le zoom ni la vue terrain ne mettent en lecture', () => {
    expect(raisonLecture({ ...EN_EDITION, tropLoin: true, vueTerrain: true })).toBeNull()
  })

  it('le plan ne demande que la vue esquisse et un zoom suffisant', () => {
    expect(raisonPlan({ vueTerrain: false, tropLoin: false }, 'coller')).toBeNull()
    expect(raisonPlan({ vueTerrain: false, tropLoin: true }, 'coller')).toBe('Zoomez pour coller.')
    expect(raisonPlan({ vueTerrain: true, tropLoin: true }, 'coller')).toBe(
      'Repassez en vue « esquisse » pour coller.',
    )
  })
})
