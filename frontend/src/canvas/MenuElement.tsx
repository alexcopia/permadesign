import { useEffect, useState } from 'react'

import type { Perspective } from '../api/client'

// Menu contextuel flottant (clic droit sur le canvas, dans l'emprise du terrain).
// Sur un élément : copier, coller, et gestion des perspectives personnalisées.
// Sur le terrain vide : coller uniquement (colle à l'endroit cliqué).
export function MenuElement({
  x,
  y,
  elementId,
  fluxId,
  perspectives,
  pressePapierVide,
  onCopier,
  onColler,
  onAnnoter,
  aAnnotation,
  annotationAffichee,
  onBasculerAnnotation,
  onTexture,
  estSurface,
  onAjouter,
  onRetirer,
  onSupprimer,
  onSupprimerFlux,
  onFermer,
}: {
  x: number
  y: number
  elementId: number | null
  fluxId: number | null
  perspectives: Perspective[]
  pressePapierVide: boolean
  onCopier: () => void
  onColler: () => void
  onAnnoter: () => void
  aAnnotation: boolean
  annotationAffichee: boolean
  onBasculerAnnotation: () => void
  onTexture: () => void
  estSurface: boolean
  onAjouter: (perspectiveId: number) => void
  onRetirer: (perspectiveId: number) => void
  onSupprimer: () => void
  onSupprimerFlux: () => void
  onFermer: () => void
}) {
  const [sous, setSous] = useState<'ajouter' | 'retirer' | null>(null)

  useEffect(() => {
    const fermer = () => onFermer()
    const onEchap = (e: KeyboardEvent) => e.key === 'Escape' && onFermer()
    window.addEventListener('mousedown', fermer)
    window.addEventListener('keydown', onEchap)
    return () => {
      window.removeEventListener('mousedown', fermer)
      window.removeEventListener('keydown', onEchap)
    }
  }, [onFermer])

  const dansPerspective = perspectives.filter((p) => elementId != null && p.element_ids.includes(elementId))
  const horsPerspective = perspectives.filter((p) => elementId == null || !p.element_ids.includes(elementId))

  // Menu d'un flux : suppression uniquement.
  if (fluxId != null) {
    return (
      <div
        className="menu-contextuel"
        style={{ left: x, top: y }}
        onMouseDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
      >
        <button
          type="button"
          className="menu-action menu-action-danger"
          onClick={() => {
            onSupprimerFlux()
            onFermer()
          }}
        >
          Supprimer le flux
          <span className="menu-raccourci">Suppr</span>
        </button>
      </div>
    )
  }

  return (
    <div
      className="menu-contextuel"
      style={{ left: x, top: y }}
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {elementId != null && (
        <button
          type="button"
          className="menu-action"
          onMouseEnter={() => setSous(null)}
          onClick={() => {
            onCopier()
            onFermer()
          }}
        >
          Copier
          <span className="menu-raccourci">Ctrl+C</span>
        </button>
      )}
      <button
        type="button"
        className="menu-action"
        disabled={pressePapierVide}
        onMouseEnter={() => setSous(null)}
        onClick={() => {
          onColler()
          onFermer()
        }}
      >
        Coller
        <span className="menu-raccourci">Ctrl+V</span>
      </button>

      {elementId != null && (
        <>
          <div className="menu-separateur" />
          <button
            type="button"
            className="menu-action"
            onMouseEnter={() => setSous(null)}
            onClick={() => {
              onAnnoter()
              onFermer()
            }}
          >
            Annoter
          </button>
          {estSurface && (
            <button
              type="button"
              className="menu-action"
              onMouseEnter={() => setSous(null)}
              onClick={() => {
                onTexture()
                onFermer()
              }}
            >
              Texture…
            </button>
          )}
          {aAnnotation && (
            <button
              type="button"
              className="menu-action"
              onMouseEnter={() => setSous(null)}
              onClick={() => {
                onBasculerAnnotation()
                onFermer()
              }}
            >
              {annotationAffichee ? "Cacher l'annotation" : "Afficher l'annotation"}
            </button>
          )}
          <div className="menu-item" onMouseEnter={() => setSous('ajouter')}>
            <span>Ajouter à la perspective</span>
            <span className="menu-fleche">▸</span>
            {sous === 'ajouter' && (
              <div className="menu-sous">
                {horsPerspective.length === 0 ? (
                  <div className="menu-vide">Aucune perspective disponible</div>
                ) : (
                  horsPerspective.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        onAjouter(p.id)
                        onFermer()
                      }}
                    >
                      {p.nom}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
          <div className="menu-item" onMouseEnter={() => setSous('retirer')}>
            <span>Retirer d'une perspective</span>
            <span className="menu-fleche">▸</span>
            {sous === 'retirer' && (
              <div className="menu-sous">
                {dansPerspective.length === 0 ? (
                  <div className="menu-vide">Dans aucune perspective</div>
                ) : (
                  dansPerspective.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        onRetirer(p.id)
                        onFermer()
                      }}
                    >
                      {p.nom}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
          <div className="menu-separateur" />
          <button
            type="button"
            className="menu-action menu-action-danger"
            onMouseEnter={() => setSous(null)}
            onClick={() => {
              onSupprimer()
              onFermer()
            }}
          >
            Supprimer
            <span className="menu-raccourci">Suppr</span>
          </button>
        </>
      )}
    </div>
  )
}
