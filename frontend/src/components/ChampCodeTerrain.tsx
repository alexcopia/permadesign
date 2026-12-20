import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { api } from '../api/client'
import { codeTerrainValide, normaliserCodeTerrain } from '../utils/codeTerrain'

// Champ « code » d'un terrain (trigramme / quadrigramme, ex. TLOD). Tant que
// l'utilisateur ne l'a pas saisi lui-même, il suit la proposition du serveur
// pour le nom courant (code libre, numéroté si besoin : TST, TST2…).
export function ChampCodeTerrain({
  nom,
  code,
  onChange,
  terrainId,
  suivreNom,
}: {
  nom: string
  code: string
  onChange: (code: string) => void
  terrainId?: number
  // Proposer automatiquement d'après le nom (création) ; sinon sur demande.
  suivreNom: boolean
}) {
  const [touche, setTouche] = useState(false)
  const [nomDiffere, setNomDiffere] = useState(nom.trim())
  // Proposition demandée après une courte pause de frappe.
  useEffect(() => {
    const minuteur = setTimeout(() => setNomDiffere(nom.trim()), 300)
    return () => clearTimeout(minuteur)
  }, [nom])
  const { data: propose } = useQuery({
    queryKey: ['terrains', 'code-propose', nomDiffere, terrainId ?? null],
    queryFn: () => api.proposerCodeTerrain(nomDiffere, terrainId),
    enabled: nomDiffere.length > 0,
    staleTime: 10_000,
  })
  useEffect(() => {
    if (suivreNom && !touche && propose) onChange(propose.code)
  }, [suivreNom, touche, propose, onChange])

  const valide = codeTerrainValide(code)
  return (
    <label>
      Code du terrain
      <div className="champ-code">
        <input
          value={code}
          maxLength={8}
          onChange={(e) => {
            setTouche(true)
            onChange(normaliserCodeTerrain(e.target.value))
          }}
          placeholder="TLOD"
          aria-invalid={!valide}
        />
        {propose && propose.code !== code && (
          <button
            type="button"
            onClick={() => {
              setTouche(false)
              onChange(propose.code)
            }}
            title="Reprendre le code proposé d'après le nom"
          >
            Proposer {propose.code}
          </button>
        )}
      </div>
      <span className="hint">
        {valide
          ? 'Trigramme ou quadrigramme pour désigner le terrain en bref (fil d’Ariane, ERP).'
          : '3 ou 4 lettres, éventuellement suivies d’un numéro (ex. TLOD, TST2).'}
      </span>
    </label>
  )
}
