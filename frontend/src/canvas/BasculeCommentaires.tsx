import { useUIStore } from '../state/uiStore'

// Afficher / masquer les icônes « commentaires » sur le plan (2D et 3D).
export function BasculeCommentaires() {
  const actif = useUIStore((s) => s.afficherCommentaires)
  const basculer = useUIStore((s) => s.basculerCommentaires)
  return (
    <button
      type="button"
      className="canvas-hud-btn"
      onClick={basculer}
      aria-pressed={actif}
      title={
        actif
          ? 'Masquer les icônes des commentaires (orangé : non lus)'
          : 'Afficher les icônes des éléments commentés (orangé : non lus)'
      }
    >
      <span aria-hidden>💬</span> Commentaires
    </button>
  )
}
