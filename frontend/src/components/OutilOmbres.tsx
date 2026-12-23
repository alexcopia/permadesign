import { useState } from 'react'

import type { OmbresRequest } from '../api/client'
import { useCalculerOmbres } from '../state/ombres'
import { Aide } from './Aide'

const SAISONS = ['Hiver', 'Équinoxe', 'Été'] as const

// Ombres portées par le relief et les grands bâtiments, posées en zones par le serveur.
export function OutilOmbres({ scenarioId, peutEditer }: { scenarioId: number; peutEditer: boolean }) {
  const calculer = useCalculerOmbres(scenarioId)
  const [saison, setSaison] = useState<NonNullable<OmbresRequest['saison']>>('Hiver')
  const [part, setPart] = useState(50)
  return (
    <form
      className="outil-ombres"
      onSubmit={(e) => {
        e.preventDefault()
        calculer.mutate({ saison, part_jour_pct: part })
      }}
    >
      <strong>
        Ombres portées
        <Aide texte="Calculées d’après le relief du territoire et ses abords (300 m), et la hauteur des grands bâtiments. Remplace le calcul précédent de la même saison." />
      </strong>
      <fieldset className="fieldset-edition" disabled={!peutEditer || calculer.isPending}>
        <label>
          Saison
          <select value={saison} onChange={(e) => setSaison(e.target.value as typeof saison)}>
            {SAISONS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          À l’ombre au moins
          <select value={part} onChange={(e) => setPart(Number(e.target.value))}>
            {[25, 50, 75, 100].map((p) => (
              <option key={p} value={p}>
                {p} % du jour
              </option>
            ))}
          </select>
        </label>
        <button type="submit" title={peutEditer ? undefined : 'Passez en mode édition'}>
          {calculer.isPending ? 'Calcul en cours…' : 'Calculer'}
        </button>
      </fieldset>
      {calculer.error && <p className="erreur">{calculer.error.message}</p>}
    </form>
  )
}
