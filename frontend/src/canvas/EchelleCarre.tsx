import type { SystemeUnites } from '../state/uiStore'
import { formatterLongueurM } from '../utils/unites'
import { DEMI_HAUTEUR_TUILE, DEMI_LARGEUR_TUILE } from './projection'

// Échelle du canvas : un carré de référence (forme d'une cellule de grille en
// projection isométrique) dont la taille à l'écran correspond à celle des
// rectangles de la grille réellement dessinés sur le canvas. `pas` est le
// nombre de cellules par rectangle de grille (1, 2 ou 6 selon le palier de
// zoom) : le carré et son label suivent donc la grille visible, pas une taille
// fixe. Se met à jour à chaque zoom/dézoom.
export function EchelleCarre({
  zoom,
  pas,
  tailleCelluleM,
  unites,
}: {
  zoom: number
  pas: number
  tailleCelluleM: number
  unites: SystemeUnites
}) {
  const marge = 3
  const largeur = 2 * DEMI_LARGEUR_TUILE * zoom * pas
  const hauteur = 2 * DEMI_HAUTEUR_TUILE * zoom * pas
  const w = largeur + marge * 2
  const h = hauteur + marge * 2
  return (
    <div className="echelle-carre" aria-label="Échelle : taille d'un carré de la grille">
      <svg width={w} height={h} role="presentation">
        <polygon
          points={`${marge},${h / 2} ${w / 2},${marge} ${w - marge},${h / 2} ${w / 2},${h - marge}`}
          fill="rgba(93, 138, 84, 0.2)"
          stroke="#3c5c36"
          strokeWidth="1.5"
        />
      </svg>
      <span className="echelle-label">{formatterLongueurM(tailleCelluleM * pas, unites)}</span>
    </div>
  )
}
