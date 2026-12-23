import { useEffect, useState } from 'react'

import type { Perspective } from '../api/client'
import type { ActionRelief } from './useActionRelief'

// Menu contextuel flottant (clic droit sur le canvas, dans l'emprise du terrain).
// Sur un élément : copier, coller, et gestion des perspectives personnalisées.
// Sur le terrain vide : coller uniquement (colle à l'endroit cliqué).
// Les actions impossibles sont grisées, leur raison en infobulle.

export function MenuElement({
  x,
  y,
  elementId,
  fluxId,
  perspectives,
  pressePapierVide,
  raisonLecture,
  raisonElement,
  raisonPlan,
  raisonCopie,
  commentable,
  raisonCommentaire,
  onCommenter,
  onCopier,
  onColler,
  onAnnoter,
  aAnnotation,
  annotationAffichee,
  onBasculerAnnotation,
  onTexture,
  estSurface,
  actionRelief,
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
  // Pourquoi la conception n'est pas modifiable (sans le stylo) ; null sinon.
  raisonLecture: string | null
  // Pourquoi cet élément-ci ne peut être supprimé, stylo tenu ou non ; null sinon.
  raisonElement: string | null
  // Pourquoi on ne peut pas coller à cet endroit du plan ; null sinon.
  raisonPlan: string | null
  // Pourquoi l'élément ne se copie pas (il vient d'une autre carte) ; null sinon.
  raisonCopie: string | null
  // Faux en consultation d'une version : les commentaires visent le scénario vivant.
  commentable: boolean
  // Pourquoi il ne se commente pas, version consultée mise à part.
  raisonCommentaire: string | null
  onCommenter: () => void
  onCopier: () => void
  onColler: () => void
  onAnnoter: () => void
  aAnnotation: boolean
  annotationAffichee: boolean
  onBasculerAnnotation: () => void
  onTexture: () => void
  estSurface: boolean
  // Source, ruisseau, baissières : action guidée par le relief ; null pour les autres.
  actionRelief: ActionRelief | null
  onAjouter: (perspectiveId: number) => void
  onRetirer: (perspectiveId: number) => void
  onSupprimer: () => void
  onSupprimerFlux: () => void
  onFermer: () => void
}) {
  const lecture = raisonLecture !== null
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
          disabled={lecture}
          title={raisonLecture ?? undefined}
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
          disabled={raisonCopie !== null}
          title={raisonCopie ?? undefined}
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
        disabled={pressePapierVide || raisonPlan !== null}
        title={raisonPlan ?? undefined}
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
            disabled={lecture}
            title={raisonLecture ?? 'Annotation : note de design, visible sur le plan et les exports'}
            onMouseEnter={() => setSous(null)}
            onClick={() => {
              onAnnoter()
              onFermer()
            }}
          >
            Annoter
          </button>
          <button
            type="button"
            className="menu-action"
            disabled={!commentable}
            title={
              commentable
                ? 'Commentaire signé à l’intention des designers (possible en lecture)'
                : (raisonCommentaire ?? 'Version consultée : commentez le scénario lui-même')
            }
            onMouseEnter={() => setSous(null)}
            onClick={() => {
              onCommenter()
              onFermer()
            }}
          >
            Commenter…
          </button>
          {estSurface && (
            <button
              type="button"
              className="menu-action"
              disabled={lecture}
              title={raisonLecture ?? undefined}
              onMouseEnter={() => setSous(null)}
              onClick={() => {
                onTexture()
                onFermer()
              }}
            >
              Texture…
            </button>
          )}
          {actionRelief && (
            <button
              type="button"
              className="menu-action"
              disabled={actionRelief.raison !== null}
              title={actionRelief.raison ?? actionRelief.description}
              onMouseEnter={() => setSous(null)}
              onClick={() => {
                actionRelief.executer()
                onFermer()
              }}
            >
              {actionRelief.libelle}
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
          <div
            className={`menu-item${lecture ? ' desactive' : ''}`}
            title={raisonLecture ?? undefined}
            onMouseEnter={() => setSous(lecture ? null : 'ajouter')}
          >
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
          <div
            className={`menu-item${lecture ? ' desactive' : ''}`}
            title={raisonLecture ?? undefined}
            onMouseEnter={() => setSous(lecture ? null : 'retirer')}
          >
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
            disabled={raisonElement !== null}
            title={raisonElement ?? undefined}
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
