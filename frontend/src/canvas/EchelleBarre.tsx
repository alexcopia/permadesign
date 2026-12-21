import type { SystemeUnites } from '../state/uiStore'
import { barreEchelle } from '../utils/echelle'

// Barre d'échelle graphique (longueur ronde, en deux segments alternés). Vaut
// pour les mesures horizontales à l'écran : exacte en vue plan, et aussi en
// isométrie le long de l'horizontale de l'écran. `pxParM` : pixels écran par
// mètre au sol.
export function EchelleBarre({
  pxParM,
  unites,
  titre,
}: {
  pxParM: number
  unites: SystemeUnites
  titre?: string
}) {
  const barre = barreEchelle(pxParM, unites)
  if (!barre) return null
  const l = barre.largeurPx
  const h = 6
  return (
    <div className="echelle-barre" title={titre} aria-label={`Échelle : ${barre.libelle}`}>
      <span className="echelle-label">{barre.libelle}</span>
      <svg width={l + 2} height={h + 2} role="presentation">
        <rect x={1} y={1} width={l / 2} height={h} fill="#3c5c36" />
        <rect x={1 + l / 2} y={1} width={l / 2} height={h} fill="#fdfbf5" />
        <rect x={1} y={1} width={l} height={h} fill="none" stroke="#3c5c36" strokeWidth={1.2} />
      </svg>
    </div>
  )
}
