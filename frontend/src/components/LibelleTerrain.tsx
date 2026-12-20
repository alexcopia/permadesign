import type { Terrain } from '../api/client'

// Terrain désigné en bref : code (trigramme / quadrigramme) puis nom. Le nom
// s'efface en premier quand la place manque (fil d'Ariane).
export function LibelleTerrain({ terrain }: { terrain: Pick<Terrain, 'code' | 'nom'> | undefined }) {
  if (!terrain) return <span className="fil-nom">Terrain</span>
  return (
    <>
      <span className="code-terrain">{terrain.code}</span>
      <span className="fil-nom">{terrain.nom}</span>
    </>
  )
}
