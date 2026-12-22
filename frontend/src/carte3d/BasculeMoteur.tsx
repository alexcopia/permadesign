import { useUIStore } from '../state/uiStore'

// Bascule entre la carte 2D (Pixi) et la carte 3D (Three.js), dans les HUD des
// deux ; le choix est mémorisé (uiStore.moteur3D).
export function BasculeMoteur() {
  const moteur3D = useUIStore((s) => s.moteur3D)
  const basculer = useUIStore((s) => s.basculerMoteur3D)
  return (
    <button
      type="button"
      className="canvas-hud-btn"
      onClick={basculer}
      aria-pressed={moteur3D}
      title={moteur3D ? 'Revenir à la carte 2D' : 'Carte 3D avec le relief réel'}
    >
      {moteur3D ? '2D' : '3D'}
    </button>
  )
}
