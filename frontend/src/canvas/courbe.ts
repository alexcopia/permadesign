// Échantillonnage d'une ligne en mode courbe (spec 3.1) : Catmull-Rom passant
// par les points de contrôle, identique à l'implémentation serveur.

export const SEGMENTS_COURBE = 8

function catmullRom(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  t: number,
): [number, number] {
  const t2 = t * t
  const t3 = t2 * t
  const coord = (i: 0 | 1) =>
    0.5 *
    (2 * p1[i] +
      (-p0[i] + p2[i]) * t +
      (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 +
      (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3)
  return [coord(0), coord(1)]
}

export function echantillonnerLigne(
  points: [number, number][],
  mode: 'angulaire' | 'courbe',
  segments = SEGMENTS_COURBE,
): [number, number][] {
  if (mode !== 'courbe' || points.length < 3) return points
  const etendus = [points[0], ...points, points[points.length - 1]]
  const resultat: [number, number][] = []
  for (let i = 1; i < etendus.length - 2; i++) {
    for (let s = 0; s < segments; s++) {
      resultat.push(
        catmullRom(etendus[i - 1], etendus[i], etendus[i + 1], etendus[i + 2], s / segments),
      )
    }
  }
  resultat.push(points[points.length - 1])
  return resultat
}
