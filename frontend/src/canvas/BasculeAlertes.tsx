import { useUIStore } from '../state/uiStore'

// Afficher / masquer les alertes de conception posées sur les éléments : pentes
// inversées des baissières (2D et 3D). Le pictogramme reprend le triangle.
export function BasculeAlertes() {
  const actif = useUIStore((s) => s.afficherAlertes)
  const basculer = useUIStore((s) => s.basculerAlertes)
  return (
    <button
      type="button"
      className="canvas-hud-btn"
      onClick={basculer}
      aria-pressed={actif}
      title={
        actif
          ? 'Masquer les alertes (pentes inversées des baissières)'
          : 'Afficher les alertes (pentes inversées des baissières)'
      }
    >
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
        <path d="M8 1.6 15 14H1z" fill="#f2b632" stroke="#5c4410" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M8 6v4" stroke="#5c4410" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="8" cy="12" r="0.9" fill="#5c4410" />
      </svg>{' '}
      Alertes
    </button>
  )
}
