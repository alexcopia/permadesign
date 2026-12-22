// Raccourcis clavier du canvas (hors saisie de texte) et suivi des touches
// modificatrices (Alt = dérogation d'accrochage, Maj = rotation de la vue).
//
// Les gestionnaires sont lus via une ref mise à jour à chaque rendu : l'écoute
// clavier n'est posée qu'une fois et appelle toujours leur version courante.

import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export interface GestionnairesClavier {
  // Éditer sur le plan (coller) : stylo, vue esquisse et zoom suffisant.
  peutEditer: boolean
  // Supprimer : le stylo suffit, à tous les zooms (c'est annulable).
  peutSupprimer: boolean
  annuler: () => void
  refaire: () => void
  copier: () => void
  coller: () => void
  // z / Maj+z : zoom avant/arrière au centre.
  zoomer: (facteur: number) => void
  // f : ajuster au terrain.
  ajusterAuTerrain: () => void
  // Maj+f : ajuster sur la sélection ; faux si rien à cadrer (repli sur f).
  ajusterSurSelection: () => boolean
  // 0 : centrer sur la zone permacole la plus proche de 0.
  centrerSurZoneZero: () => void
  terminerTrace: () => void
  // Échap : désarme l'outil, vide la sélection, quitte le mode flux.
  echapper: () => void
  // Suppr/Retour arrière : supprime le flux ou les éléments sélectionnés.
  supprimerSelection: () => void
}

const FACTEUR_ZOOM_CLAVIER = 1.3

// Suivi des touches modificatrices : Alt (lu au clic, donc en ref) et Maj
// (affichage du curseur de rotation, donc en état).
export function useTouchesModificatrices() {
  const altRef = useRef(false)
  const [majEnfoncee, setMajEnfoncee] = useState(false)
  useEffect(() => {
    const suivre = (e: KeyboardEvent) => {
      altRef.current = e.altKey
      setMajEnfoncee(e.shiftKey)
    }
    window.addEventListener('keydown', suivre)
    window.addEventListener('keyup', suivre)
    return () => {
      window.removeEventListener('keydown', suivre)
      window.removeEventListener('keyup', suivre)
    }
  }, [])
  return { altRef, majEnfoncee }
}

export function useRaccourcisClavier(gestionnaires: GestionnairesClavier) {
  const ref = useRef(gestionnaires)
  useLayoutEffect(() => {
    ref.current = gestionnaires
  })

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const cible = document.activeElement
      if (cible instanceof HTMLInputElement || cible instanceof HTMLTextAreaElement) return
      const g = ref.current
      const touche = e.key.toLowerCase()
      const agir = (action: () => void) => {
        action()
        e.preventDefault()
      }
      if (e.ctrlKey || e.metaKey) {
        if (touche === 'z' && !e.shiftKey) return agir(g.annuler)
        if (touche === 'y' || (touche === 'z' && e.shiftKey)) return agir(g.refaire)
        if (touche === 'c') return agir(g.copier)
        if (touche === 'v') return agir(() => g.peutEditer && g.coller())
      }
      // Navigation : z = zoom avant, Maj+z = zoom arrière, f = ajuster au
      // terrain, Maj+f = ajuster sur l'élément sélectionné, 0 = zone 0.
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (touche === 'z') {
          return agir(() => g.zoomer(e.shiftKey ? 1 / FACTEUR_ZOOM_CLAVIER : FACTEUR_ZOOM_CLAVIER))
        }
        if (touche === 'f') {
          return agir(() => {
            if (!(e.shiftKey && g.ajusterSurSelection())) g.ajusterAuTerrain()
          })
        }
        if (touche === '0') return agir(g.centrerSurZoneZero)
      }
      if (e.key === 'Enter') g.terminerTrace()
      if (e.key === 'Escape') g.echapper()
      if ((e.key === 'Delete' || e.key === 'Backspace') && g.peutSupprimer) g.supprimerSelection()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
