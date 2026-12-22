// Lecture du relief d'un terrain (pur, sans Three.js : sert aussi au plan 2D).

import type { PatchModele, ReliefTerrain } from '../api/client'
import type { PointLocal } from './geo'

// Altitude (m) au point local, interpolation bilinéaire bornée à l'emprise du
// MNT (miroir de backend/app/services/mnt.py::altitude_locale).
export function altitudeLocale(relief: ReliefTerrain, p: PointLocal): number {
  const { mnt, altitudes } = relief
  const nl = mnt.nb_lignes
  const nc = mnt.nb_colonnes
  const fi = Math.min(Math.max((mnt.origine_nord_m - p.nord) / mnt.pas_m, 0), nl - 1)
  const fj = Math.min(Math.max((p.est - mnt.origine_est_m) / mnt.pas_m, 0), nc - 1)
  const i0 = Math.min(Math.floor(fi), Math.max(nl - 2, 0))
  const j0 = Math.min(Math.floor(fj), Math.max(nc - 2, 0))
  const i1 = Math.min(i0 + 1, nl - 1)
  const j1 = Math.min(j0 + 1, nc - 1)
  const ti = fi - i0
  const tj = fj - j0
  const a = altitudes[i0 * nc + j0]
  const b = altitudes[i0 * nc + j1]
  const c = altitudes[i1 * nc + j0]
  const d = altitudes[i1 * nc + j1]
  return (a * (1 - tj) + b * tj) * (1 - ti) + (c * (1 - tj) + d * tj) * ti
}

// Modelé d'un ouvrage : Δz à ajouter au relief initial.
export type PatchDeltas = Pick<
  PatchModele,
  'pas_m' | 'origine_est_m' | 'origine_nord_m' | 'nb_colonnes' | 'nb_lignes' | 'deltas'
>

// Δz du patch au point local (bilinéaire, 0 hors du patch).
export function deltaPatch(p: PatchDeltas, est: number, nord: number): number {
  const fi = (p.origine_nord_m - nord) / p.pas_m
  const fj = (est - p.origine_est_m) / p.pas_m
  if (fi < 0 || fj < 0 || fi > p.nb_lignes - 1 || fj > p.nb_colonnes - 1) return 0
  const i0 = Math.min(Math.floor(fi), Math.max(p.nb_lignes - 2, 0))
  const j0 = Math.min(Math.floor(fj), Math.max(p.nb_colonnes - 2, 0))
  const i1 = Math.min(i0 + 1, p.nb_lignes - 1)
  const j1 = Math.min(j0 + 1, p.nb_colonnes - 1)
  const ti = fi - i0
  const tj = fj - j0
  const d = p.deltas
  const n = p.nb_colonnes
  return (
    (d[i0 * n + j0] * (1 - tj) + d[i0 * n + j1] * tj) * (1 - ti) +
    (d[i1 * n + j0] * (1 - tj) + d[i1 * n + j1] * tj) * ti
  )
}
