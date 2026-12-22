import { useAvancementCalcul } from '../state/avancementCalcul'
import { useUIStore } from '../state/uiStore'
import { texteAvancement } from '../utils/avancement'

// Bandeau « calcul en cours » : ce que fait le serveur, et où il en est.
export function AvancementCalcul({ scenarioId }: { scenarioId: number }) {
  const unites = useUIStore((s) => s.unites)
  const { actif, avancement } = useAvancementCalcul(scenarioId)
  if (!actif) return null
  const total = avancement?.total ?? null
  return (
    <div
      className="canvas-bandeau avancement"
      role="progressbar"
      aria-label={texteAvancement(avancement, unites)}
      aria-valuemin={0}
      aria-valuemax={total ?? undefined}
      aria-valuenow={total === null ? undefined : avancement?.fait}
    >
      <span className="avancement-roue" />
      <span>{texteAvancement(avancement, unites)}</span>
      {total !== null && avancement && <progress value={avancement.fait} max={total} aria-hidden="true" />}
    </div>
  )
}
