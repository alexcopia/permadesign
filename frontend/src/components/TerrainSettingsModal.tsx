import { useState } from 'react'

import type { Terrain } from '../api/client'
import { useModifierTerrain } from '../api/hooks'
import { useUIStore } from '../state/uiStore'
import { codeTerrainValide } from '../utils/codeTerrain'
import { estTerritoire } from '../utils/territoire'
import { formatterCellule, PREREGLAGES_CELLULE } from '../utils/unites'
import { ChampCodeTerrain } from './ChampCodeTerrain'
import { OptionAnimations } from './OptionAnimations'

// Paramètres du terrain (spec 12.14) : échelle et rotation modifiables après
// création. La taille de cellule est un préréglage par système d'unités (12.9).

export function TerrainSettingsModal({
  terrain,
  onClose,
}: {
  terrain: Terrain
  onClose: () => void
}) {
  const unites = useUIStore((s) => s.unites)
  const setUnites = useUIStore((s) => s.setUnites)
  const modifier = useModifierTerrain(terrain.id)
  const [nom, setNom] = useState(terrain.nom)
  const [code, setCode] = useState(terrain.code)
  const [erreur, setErreur] = useState<string | null>(null)
  const [taille, setTaille] = useState(terrain.taille_cellule_m)
  const [rotation, setRotation] = useState(terrain.rotation_deg)
  const territoire = estTerritoire(terrain)

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>{territoire ? 'Paramètres du territoire' : 'Paramètres du terrain'}</h2>
        <label>
          Nom
          <input value={nom} onChange={(e) => setNom(e.target.value)} />
        </label>
        <ChampCodeTerrain nom={nom} code={code} onChange={setCode} terrainId={terrain.id} suivreNom={false} />
        {/* Celle d'un territoire est réglée d'office sur son étendue. */}
        {!territoire && (
        <label>
          Taille de cellule — actuelle : {formatterCellule(taille, unites)}
          <div className="preset-row">
            {(['metrique', 'imperial'] as const).map((systeme) => (
              <button
                key={systeme}
                type="button"
                className={Math.abs(taille - PREREGLAGES_CELLULE[systeme].valeur_m) < 1e-6 ? 'actif' : ''}
                onClick={() => setTaille(PREREGLAGES_CELLULE[systeme].valeur_m)}
              >
                {PREREGLAGES_CELLULE[systeme].libelle}
              </button>
            ))}
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={taille}
              onChange={(e) => setTaille(Number(e.target.value))}
            />
          </div>
        </label>
        )}
        <label>
          Rotation grille → nord (degrés)
          <input
            type="number"
            step="1"
            value={rotation}
            onChange={(e) => setRotation(Number(e.target.value))}
          />
        </label>
        <label>
          Unités d'affichage
          <div className="bascule">
            <button
              type="button"
              className={unites === 'metrique' ? 'actif' : ''}
              onClick={() => setUnites('metrique')}
            >
              Métrique (m)
            </button>
            <button
              type="button"
              className={unites === 'imperial' ? 'actif' : ''}
              onClick={() => setUnites('imperial')}
            >
              Impérial (ft)
            </button>
          </div>
          <span className="hint">Préférence d'affichage — le stockage interne reste métrique.</span>
        </label>
        <OptionAnimations />
        <p className="hint">
          Ancrage GPS : {terrain.ancrage_lat.toFixed(5)}, {terrain.ancrage_lon.toFixed(5)} — la
          transformation grille → GPS utilise l'ancrage, l'échelle et la rotation.
        </p>
        <div className="modal-actions">
          <button type="button" onClick={onClose}>
            Annuler
          </button>
          {erreur && <span className="erreur">{erreur}</span>}
          <button
            type="button"
            className="primaire"
            disabled={!codeTerrainValide(code)}
            onClick={() =>
              modifier.mutate(
                { nom, code, taille_cellule_m: taille, rotation_deg: rotation },
                {
                  onSuccess: onClose,
                  onError: (e) => setErreur(e instanceof Error ? e.message : 'Enregistrement impossible'),
                },
              )
            }
          >
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  )
}
