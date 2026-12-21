import { marked } from 'marked'
import { type MouseEvent as ReactMouseEvent, useRef, useState } from 'react'

import type { Annotation, AnnotationUpdate, ElementScenario } from '../api/client'
import { pointReference } from './geometrieUtils'
import { type Camera, ecranVersMonde, mondeVersEcran, type Point2D } from './projection'

marked.use({ breaks: true, gfm: true })

function rendreMarkdown(texte: string): string {
  return marked.parse(texte || '', { async: false }) as string
}

const IconeCorbeille = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6M14 11v6" />
    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
  </svg>
)

const IconeOeil = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
)

// Couche HTML superposée au canvas : chaque annotation visible est affichée
// dans une boîte de texte markdown, toujours rendue face à l'écran (jamais
// déformée par la projection isométrique), reliée à son élément par un trait.
// La boîte est déplaçable à la souris ; son décalage est enregistré au lâcher.
// Chaque annotation se ferme (cache) unitairement : l'export image reprend les
// annotations affichées, sans leur barre d'outils. Les annotations sont du
// design : déplacer, éditer, supprimer demandent le stylo (`modifiable`) ;
// les cacher reste possible en lecture (local à l'affichage).
export function AnnotationsCouche({
  annotations,
  elementsParId,
  camera,
  modifiable,
  onModifier,
  onSupprimer,
  onCacher,
}: {
  annotations: Annotation[]
  elementsParId: Map<number, ElementScenario>
  camera: Camera
  modifiable: boolean
  onModifier: (annotationId: number, data: AnnotationUpdate) => void
  onSupprimer: (annotationId: number) => void
  onCacher: (annotation: Annotation) => void
}) {
  const racineRef = useRef<HTMLDivElement>(null)
  // Décalage en cours de déplacement (rendu fluide avant enregistrement).
  const dragRef = useRef<{ id: number; offsetStart: Point2D; mondeStart: Point2D; courant: Point2D } | null>(null)
  const [offsetLive, setOffsetLive] = useState<{ id: number; x: number; y: number } | null>(null)
  const [edition, setEdition] = useState<number | null>(null)
  // Annotation en attente de confirmation de suppression (popup).
  const [aSupprimer, setASupprimer] = useState<Annotation | null>(null)

  const mondeSousSouris = (e: MouseEvent | ReactMouseEvent): Point2D => {
    const rect = racineRef.current!.getBoundingClientRect()
    return ecranVersMonde({ x: e.clientX - rect.left, y: e.clientY - rect.top }, camera)
  }

  const demarrerDrag = (a: Annotation, e: ReactMouseEvent) => {
    if (e.button !== 0) return
    e.stopPropagation()
    const mondeStart = mondeSousSouris(e)
    dragRef.current = {
      id: a.id,
      offsetStart: { x: a.offset_x, y: a.offset_y },
      mondeStart,
      courant: { x: a.offset_x, y: a.offset_y },
    }
    const onMove = (ev: MouseEvent) => {
      const d = dragRef.current
      if (!d) return
      const m = mondeSousSouris(ev)
      d.courant = {
        x: d.offsetStart.x + (m.x - d.mondeStart.x),
        y: d.offsetStart.y + (m.y - d.mondeStart.y),
      }
      setOffsetLive({ id: d.id, x: d.courant.x, y: d.courant.y })
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      const d = dragRef.current
      dragRef.current = null
      setOffsetLive(null)
      if (d) {
        onModifier(d.id, {
          offset_x: Math.round(d.courant.x * 100) / 100,
          offset_y: Math.round(d.courant.y * 100) / 100,
        })
      }
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  return (
    <div ref={racineRef} className="annotations-couche">
      <svg className="annotations-traits">
        {annotations.map((a) => {
          const element = elementsParId.get(a.element_id)
          if (!element || !a.visible || !element.visible) return null
          const ref = pointReference(element.geometrie)
          const off = offsetLive?.id === a.id ? offsetLive : { x: a.offset_x, y: a.offset_y }
          const pElement = mondeVersEcran(ref, camera)
          const pBoite = mondeVersEcran({ x: ref.x + off.x, y: ref.y + off.y }, camera)
          return (
            <g key={a.id}>
              <line x1={pElement.x} y1={pElement.y} x2={pBoite.x} y2={pBoite.y} stroke="#8a6a4c" strokeWidth="1" strokeDasharray="3 3" />
              <circle cx={pElement.x} cy={pElement.y} r="3" fill="#8a6a4c" />
            </g>
          )
        })}
      </svg>
      {annotations.map((a) => {
        const element = elementsParId.get(a.element_id)
        if (!element || !a.visible || !element.visible) return null
        const ref = pointReference(element.geometrie)
        const off = offsetLive?.id === a.id ? offsetLive : { x: a.offset_x, y: a.offset_y }
        const p = mondeVersEcran({ x: ref.x + off.x, y: ref.y + off.y }, camera)
        return (
          <div key={a.id} className="annotation-boite" style={{ left: p.x, top: p.y }}>
            <div
              className={`annotation-barre${modifiable ? '' : ' fixe'}`}
              onMouseDown={(e) => modifiable && demarrerDrag(a, e)}
            >
              {modifiable && (
                <>
                  <span className="annotation-poignee" title="Déplacer">⠿</span>
                  <button
                    type="button"
                    title="Éditer"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={() => setEdition(edition === a.id ? null : a.id)}
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    className="annotation-corbeille"
                    title="Supprimer l'annotation"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={() => setASupprimer(a)}
                  >
                    <IconeCorbeille />
                  </button>
                </>
              )}
              <button
                type="button"
                className="annotation-cacher"
                title="Fermer l'annotation (la réafficher : clic droit sur l'élément ou Perspectives)"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => onCacher(a)}
              >
                <IconeOeil />
              </button>
            </div>
            {edition === a.id && modifiable ? (
              <textarea
                className="annotation-edit"
                defaultValue={a.texte}
                autoFocus
                onBlur={(e) => {
                  if (e.target.value !== a.texte) {
                    onModifier(a.id, { texte: e.target.value })
                  }
                  setEdition(null)
                }}
              />
            ) : (
              <div
                className="annotation-md"
                onDoubleClick={() => modifiable && setEdition(a.id)}
                dangerouslySetInnerHTML={{ __html: rendreMarkdown(a.texte) }}
              />
            )}
          </div>
        )
      })}

      {aSupprimer && (
        <div
          className="modal-backdrop"
          style={{ pointerEvents: 'auto' }}
          onClick={() => setASupprimer(null)}
        >
          <div className="modal modal-confirm" onClick={(e) => e.stopPropagation()}>
            <h2>Supprimer l'annotation</h2>
            <p>Supprimer cette annotation ? Cette action est définitive.</p>
            <div className="modal-actions">
              <button type="button" onClick={() => setASupprimer(null)}>
                Annuler
              </button>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  onSupprimer(aSupprimer.id)
                  setASupprimer(null)
                }}
              >
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
