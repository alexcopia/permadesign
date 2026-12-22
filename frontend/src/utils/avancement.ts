import type { Avancement } from '../api/client'
import type { SystemeUnites } from '../state/uiStore'
import { formatterSurfaceM2 } from './unites'

const HECTARE_M2 = 10_000
const nombre = (v: number, decimales = 0) => v.toLocaleString('fr-FR', { maximumFractionDigits: decimales })

// Une surface indicative : en hectares dès le premier.
function surface(m2: number, unites: SystemeUnites): string {
  if (unites === 'imperial') return formatterSurfaceM2(m2, unites)
  if (m2 < HECTARE_M2) return `${nombre(m2)} m²`
  return `${nombre(m2 / HECTARE_M2, m2 < 10 * HECTARE_M2 ? 1 : 0)} ha`
}

// Ce que fait le serveur, en une ligne. Null : rien de publié encore.
export function texteAvancement(a: Avancement | null, unites: SystemeUnites): string {
  if (!a) return 'Calcul des baissières en cours…'
  const sur = a.surface_m2 ? ` sur ${surface(a.surface_m2, unites)}` : ''
  if (a.etape === 'trace') return `Tracé des baissières${sur}… ${nombre(a.fait)} tracée${a.fait > 1 ? 's' : ''}`
  return `Calcul du terrassement${sur}… ${nombre(a.fait)} ouvrage${a.fait > 1 ? 's' : ''} sur ${nombre(a.total ?? 0)}`
}
