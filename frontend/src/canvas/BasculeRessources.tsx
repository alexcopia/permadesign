import { useUIStore } from '../state/uiStore'

// Afficher / masquer les pastilles « ressources liées par l'ERP » (2D et 3D).
// Le pictogramme reprend la pastille : rond bois, deux maillons.
export function BasculeRessources() {
  const actif = useUIStore((s) => s.afficherRessources)
  const basculer = useUIStore((s) => s.basculerRessources)
  return (
    <button
      type="button"
      className="canvas-hud-btn"
      onClick={basculer}
      aria-pressed={actif}
      title={
        actif
          ? 'Masquer les pastilles des ressources liées par l’ERP'
          : 'Afficher les pastilles des ressources liées par l’ERP (plans, maquettes, implantations…)'
      }
    >
      <svg className="picto-ressources" viewBox="0 0 16 16" width="14" height="14" aria-hidden>
        <circle cx="8" cy="8" r="7" fill="#8a6a3e" stroke="#fdfbf5" strokeWidth="1.3" />
        <rect x="3.4" y="7.1" width="5.2" height="3.2" rx="1.6" fill="none" stroke="#fdfbf5" strokeWidth="1.2" />
        <rect x="7.4" y="5.7" width="5.2" height="3.2" rx="1.6" fill="none" stroke="#fdfbf5" strokeWidth="1.2" />
      </svg>{' '}
      Ressources
    </button>
  )
}
