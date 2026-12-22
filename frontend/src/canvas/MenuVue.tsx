import { type ReactNode, useState } from 'react'

import { useUIStore } from '../state/uiStore'

// Menu « Vue ▾ » du HUD (2D et 3D) : options propres à la vue (`children`, qui
// reçoit de quoi refermer le menu), puis celles communes aux deux.
export function MenuVue({ children }: { children?: (fermer: () => void) => ReactNode }) {
  const [ouvert, setOuvert] = useState(false)
  const fermer = () => setOuvert(false)
  const animations = useUIStore((s) => s.animations)
  const setAnimations = useUIStore((s) => s.setAnimations)
  return (
    <div className="canvas-vue-menu">
      <button
        type="button"
        className="canvas-hud-btn"
        onClick={() => setOuvert((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={ouvert}
        title="Options d'affichage"
      >
        Vue ▾
      </button>
      {ouvert && (
        <>
          <div className="menu-profil-fond" onClick={fermer} />
          <div className="canvas-vue-liste" role="menu">
            {children?.(fermer)}
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={animations}
              onClick={() => setAnimations(!animations)}
              title="Courant de l’eau : triangles en mouvement, ou fixes"
            >
              {animations ? '☑' : '☐'} Animations
            </button>
          </div>
        </>
      )}
    </div>
  )
}
