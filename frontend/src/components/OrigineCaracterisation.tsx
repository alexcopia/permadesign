// Origine d'une caractérisation en cache (estimation du fournisseur ou saisie),
// avec les actions du propriétaire : modifier à la main, revenir à l'estimation.
export function OrigineCaracterisation({
  valeur,
  estimation,
  modifiable,
  enCours,
  onModifier,
  onReestimer,
}: {
  valeur: { origine?: string; maj_le?: string | null }
  estimation: string
  modifiable: boolean
  enCours: boolean
  onModifier: () => void
  onReestimer: () => void
}) {
  const date = valeur.maj_le ? new Date(valeur.maj_le).toLocaleDateString('fr-FR') : null
  const manuel = valeur.origine === 'manuel'
  return (
    <div className="caracterisation-pied">
      <p className="hint climat-source">
        {manuel ? `Saisi à la main${date ? ` le ${date}` : ''}.` : `${estimation}${date ? ` (le ${date})` : ''}.`}
      </p>
      {modifiable && (
        <span className="caracterisation-actions">
          <button type="button" className="lien-reset" onClick={onModifier}>
            Modifier
          </button>
          {manuel && (
            <button
              type="button"
              className="lien-reset"
              disabled={enCours}
              onClick={onReestimer}
              title="Abandonner la saisie et revenir aux valeurs estimées"
            >
              Réestimer
            </button>
          )}
        </span>
      )}
    </div>
  )
}
