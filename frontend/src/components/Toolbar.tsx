import { useState } from 'react'

import type { PrimitiveGeometrique, TypeCatalogue } from '../api/client'
import { ICONES } from '../canvas/iconRegistry'
import { useUIStore } from '../state/uiStore'

const TYPES: TypeCatalogue[] = ['guilde', 'mare', 'poulailler', 'chemin']

const LIBELLES_PRIMITIVES: Record<PrimitiveGeometrique, string> = {
  point: 'Point',
  cercle: 'Cercle',
  ellipse: 'Ellipse',
  polygone: 'Polygone',
  ligne: 'Ligne',
}

export function Toolbar() {
  const outilArme = useUIStore((s) => s.outilArme)
  const armerOutil = useUIStore((s) => s.armerOutil)
  const desarmerOutil = useUIStore((s) => s.desarmerOutil)
  const traceEnCours = useUIStore((s) => s.traceEnCours)
  const [choixPrimitivePour, setChoixPrimitivePour] = useState<TypeCatalogue | null>(null)

  const cliquerType = (type: TypeCatalogue) => {
    const primitives = ICONES[type].primitives
    if (primitives.length === 1) {
      armerOutil({ type, primitive: primitives[0] })
      setChoixPrimitivePour(null)
    } else {
      // Type à primitives multiples : sous-sélection avant l'armement du curseur.
      setChoixPrimitivePour(choixPrimitivePour === type ? null : type)
    }
  }

  const enTrace =
    outilArme && (outilArme.primitive === 'polygone' || outilArme.primitive === 'ligne')

  return (
    <aside className="toolbar">
      <h2>Catalogue</h2>
      {TYPES.map((type) => {
        const icone = ICONES[type]
        const actif = outilArme?.type === type
        return (
          <div key={type} className="toolbar-entry">
            <button
              type="button"
              className={`toolbar-btn${actif ? ' actif' : ''}`}
              onClick={() => cliquerType(type)}
            >
              <span
                className={`swatch swatch-${type}`}
                style={{ backgroundColor: `#${icone.couleur.toString(16).padStart(6, '0')}` }}
              />
              {icone.libelle}
            </button>
            {choixPrimitivePour === type && (
              <div className="popover-primitives">
                {icone.primitives.map((primitive) => (
                  <button
                    key={primitive}
                    type="button"
                    onClick={() => {
                      armerOutil({ type, primitive })
                      setChoixPrimitivePour(null)
                    }}
                  >
                    {LIBELLES_PRIMITIVES[primitive]}
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      })}

      {outilArme && (
        <div className="aide-pose">
          <p>
            <strong>
              {ICONES[outilArme.type].libelle} — {LIBELLES_PRIMITIVES[outilArme.primitive]}
            </strong>
          </p>
          {outilArme.primitive === 'point' && <p>Cliquez pour poser.</p>}
          {outilArme.primitive === 'cercle' && (
            <p>Cliquez le centre, puis cliquez pour fixer le rayon.</p>
          )}
          {outilArme.primitive === 'ellipse' && (
            <p>
              Cliquez le centre, puis cliquez pour fixer le grand rayon et l'orientation. Les
              poignées ajustent ensuite chaque rayon.
            </p>
          )}
          {outilArme.primitive === 'polygone' &&
            (ICONES[outilArme.type].poseRectangulaire ? (
              <p>Cliquez deux coins opposés du rectangle.</p>
            ) : (
              <p>
                Cliquez chaque sommet ({traceEnCours.length} posé
                {traceEnCours.length > 1 ? 's' : ''}). Recliquez le premier point ou appuyez sur
                Entrée pour fermer (3 minimum).
              </p>
            ))}
          {outilArme.primitive === 'ligne' && (
            <p>
              Cliquez chaque point ({traceEnCours.length} posé{traceEnCours.length > 1 ? 's' : ''}
              ). Entrée pour terminer (2 minimum).
            </p>
          )}
          <p>Échap pour annuler.</p>
          <button type="button" onClick={desarmerOutil}>
            Annuler la pose
          </button>
        </div>
      )}
      {!outilArme && (
        <div className="aide-pose aide-passive">
          <p>Cliquez un élément pour le sélectionner et le déplacer.</p>
          <p>Glissez le fond pour vous déplacer, molette pour zoomer.</p>
          <p>Maj + glisser pour tourner la vue.</p>
        </div>
      )}
      {enTrace && null}
    </aside>
  )
}
