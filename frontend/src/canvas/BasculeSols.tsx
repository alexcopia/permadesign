import { useUIStore } from '../state/uiStore'

// Afficher / masquer les zones de sol du terrain (2D et 3D). Le pictogramme
// reprend les horizons d'une coupe de sol.
export function BasculeSols() {
  const actif = useUIStore((s) => s.afficherSols)
  const setAfficher = useUIStore((s) => s.setAfficherSols)
  return (
    <button
      type="button"
      className="canvas-hud-btn"
      onClick={() => setAfficher(!actif)}
      aria-pressed={actif}
      title={actif ? 'Masquer les zones de sol du terrain' : 'Afficher les zones de sol du terrain'}
    >
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
        <path d="M2 2.5h12v3H2z" fill="#7d4038" />
        <path d="M2 5.5h12v4H2z" fill="#b98352" />
        <path d="M2 9.5h12v4H2z" fill="#e3c565" />
        <path d="M2 2.5h12v11H2z" fill="none" stroke="#5b3d28" strokeWidth="1.2" strokeLinejoin="round" />
      </svg>{' '}
      Sols
    </button>
  )
}
