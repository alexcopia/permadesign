import { type Camera, directionEcran } from './projection'

// Boussole du canvas : indique la direction du nord géographique projetée dans
// la vue isométrique. Le nord du monde dépend de la transformation grille→nord
// du terrain (rotation_deg) ; ma convention de projection place le nord vers
// -y quand rotation_deg = 0. L'aiguille tourne avec la rotation de la vue.
export function BoussoleNord({
  camera,
  rotationTerrainDeg,
  onOrienterNord,
}: {
  camera: Camera
  rotationTerrainDeg: number
  onOrienterNord?: () => void
}) {
  const rot = (rotationTerrainDeg * Math.PI) / 180
  // Vecteur nord en coordonnées du monde (rotation_deg = 0 -> (0, -1)).
  const nordMonde = { x: Math.sin(rot), y: -Math.cos(rot) }
  const dir = directionEcran(nordMonde, camera)
  const angle = Math.atan2(dir.y, dir.x) // radians, repère écran (y vers le bas)

  const c = 22
  const rTip = 13
  const rLabel = 17
  const largeur = 4.5
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const perpCos = Math.cos(angle + Math.PI / 2)
  const perpSin = Math.sin(angle + Math.PI / 2)

  const tip = { x: c + rTip * cos, y: c + rTip * sin }
  const base = { x: c - rTip * cos, y: c - rTip * sin }
  const g1 = { x: c + largeur * perpCos, y: c + largeur * perpSin }
  const g2 = { x: c - largeur * perpCos, y: c - largeur * perpSin }
  const label = { x: c + rLabel * cos, y: c + rLabel * sin }

  return (
    <button
      type="button"
      className="boussole-nord"
      onClick={onOrienterNord}
      title="Orienter le canevas au nord (re-cliquer : sud)"
      aria-label="Orienter le canevas au nord (re-cliquer pour le sud)"
    >
      <svg width="44" height="44" role="presentation">
        <circle cx={c} cy={c} r="20" fill="rgba(253, 251, 245, 0.82)" stroke="#d9d2c0" strokeWidth="1" />
        {/* Demi-aiguille sud (neutre). */}
        <polygon
          points={`${base.x},${base.y} ${g1.x},${g1.y} ${g2.x},${g2.y}`}
          fill="#8f8779"
        />
        {/* Demi-aiguille nord (accent orange, jamais rouge/vert — accessibilité). */}
        <polygon points={`${tip.x},${tip.y} ${g1.x},${g1.y} ${g2.x},${g2.y}`} fill="#c07b3a" />
        {/* « N » maintenu à l'endroit, à la pointe nord. */}
        <text
          x={label.x}
          y={label.y}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="10"
          fontWeight="700"
          fill="#3a372f"
        >
          N
        </text>
      </svg>
    </button>
  )
}
