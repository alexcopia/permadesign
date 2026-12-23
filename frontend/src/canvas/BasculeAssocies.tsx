import { useUIStore } from '../state/uiStore'

// Afficher / masquer ce que d'autres cartes apportent à celle-ci (2D et 3D) : sur un
// terrain, les éléments de son territoire ; sur un territoire, les interfaces de ses
// terrains. Sans objet s'il n'y en a pas.
export function BasculeAssocies({ territoire, nb }: { territoire: boolean; nb: number }) {
  const actif = useUIStore((s) => s.afficherAssocies)
  const basculer = useUIStore((s) => s.basculerAssocies)
  if (nb === 0) return null
  const quoi = territoire
    ? 'les interfaces des terrains : sorties d’eau, haies et mares en bordure'
    : 'les éléments du territoire présents sur ce terrain'
  return (
    <button
      type="button"
      className="canvas-hud-btn"
      onClick={basculer}
      aria-pressed={actif}
      title={`${actif ? 'Masquer' : 'Afficher'} ${quoi} (${nb})`}
    >
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
        <path d="M1.8 4.2 8 1.6l6.2 2.6v7.6L8 14.4l-6.2-2.6z" fill="none" stroke="#5b4a6b" strokeWidth="1.3" strokeDasharray="2.2 1.4" />
        <path d="M5 6.4 8 5l3 1.4v3.2L8 11 5 9.6z" fill="#a7a59c" stroke="#4d4b45" strokeWidth="1.1" />
      </svg>{' '}
      {territoire ? 'Interfaces' : 'Territoire'}
    </button>
  )
}
