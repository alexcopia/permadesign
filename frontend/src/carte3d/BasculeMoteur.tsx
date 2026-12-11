import { useUIStore } from '../state/uiStore'

// Bascule temporaire entre moteurs (retirée en fin de branche, jalon J8).
export function BasculeMoteur() {
  const moteur3D = useUIStore((s) => s.moteur3D)
  const basculer = useUIStore((s) => s.basculerMoteur3D)
  return (
    <button
      type="button"
      className="canvas-hud-btn"
      onClick={basculer}
      aria-pressed={moteur3D}
      title={moteur3D ? 'Revenir à la carte 2D (édition)' : 'Carte 3D avec le relief réel (aperçu)'}
    >
      {moteur3D ? '2D' : '3D'}
    </button>
  )
}
