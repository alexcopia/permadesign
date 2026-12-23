import { useState } from 'react'

import type { Catalogue, ScenarioDetail } from '../api/client'
import { useTypesFlux } from '../api/hooks'
import { couleurRessource, libelleRessource, ressourceDuFlux } from '../utils/echanges'
import { iconeDElement } from '../utils/semiologie'
import { Echantillon } from './Echantillon'

const CLE = 'permadesign.legende'

// Légende d'une carte de territoire : seulement ce qu'elle montre. Une ligne par style :
// les rangs d'une voie, les états d'un corridor ont chacun la leur.
export function LegendeTerritoire({ scenario, catalogue }: { scenario: ScenarioDetail; catalogue: Catalogue }) {
  const [ouverte, setOuverte] = useState(() => localStorage.getItem(CLE) !== '0')
  const { data: typesFlux } = useTypesFlux()
  const basculer = () => {
    localStorage.setItem(CLE, ouverte ? '0' : '1')
    setOuverte(!ouverte)
  }

  const types = new Map(catalogue.types.map((t, rang) => [t.slug, { ...t, rang }]))
  const lignes = new Map<string, { rang: number; libelle: string; genre: 'zone' | 'ligne' | 'point'; icone: ReturnType<typeof iconeDElement> }>()
  for (const e of scenario.elements) {
    const type = types.get(e.type_catalogue)
    if (!e.visible || !type) continue
    const icone = iconeDElement(type, e.attributs)
    const geo = e.geometrie.type
    const genre = geo === 'ligne' || geo === 'point' ? geo : 'zone'
    const cle = `${type.slug}-${genre}-${JSON.stringify(icone)}`
    if (lignes.has(cle)) continue
    const a = e.attributs
    const variante = genre === 'ligne' ? [a?.rang, a?.trame, a?.etat].filter(Boolean).join(', ').toLowerCase() : ''
    lignes.set(cle, { rang: type.rang, libelle: variante ? `${type.libelle} (${variante})` : type.libelle, genre, icone })
  }
  const ressources = [...new Set(scenario.flux.filter((f) => f.visible).map(ressourceDuFlux))]
  if (lignes.size + ressources.length === 0) return null

  return (
    <section className={`legende-territoire${ouverte ? '' : ' repliee'}`} aria-label="Légende">
      <button type="button" className="legende-titre" onClick={basculer} aria-expanded={ouverte}>
        {ouverte ? '▾' : '▸'} Légende
      </button>
      {ouverte && (
        <ul>
          {[...lignes].sort(([, a], [, b]) => a.rang - b.rang).map(([cle, l], i) => (
            <li key={cle}>
              <Echantillon icone={l.icone} genre={l.genre} nom={`legende-${i}`} /> {l.libelle}
            </li>
          ))}
          {ressources.map((r) => (
            <li key={`flux-${r}`}>
              <svg viewBox="0 0 32 16" width="32" height="16" aria-hidden="true">
                <path d="M2 8h19" stroke={`#${couleurRessource(r).toString(16).padStart(6, '0')}`} strokeWidth="5" />
                <path d="M20 2v12l10-6z" fill={`#${couleurRessource(r).toString(16).padStart(6, '0')}`} />
              </svg>{' '}
              {libelleRessource(r, typesFlux)}
            </li>
          ))}
          {ressources.length > 0 && <li className="hint">Épaisseur : quantité par an, à unité égale</li>}
        </ul>
      )}
    </section>
  )
}
