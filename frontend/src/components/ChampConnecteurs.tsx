import { useTypesFlux } from '../api/hooks'
import type { Connecteur } from '../utils/echanges'

const PERIODES = ['jour', 'semaine', 'mois', 'saison', 'an'] as const
const SENS = [
  { cle: 'surplus', titre: 'Surplus à céder', ajout: 'Ajouter un surplus' },
  { cle: 'besoin', titre: 'Besoins à couvrir', ajout: 'Ajouter un besoin' },
] as const

// Ressources qu'un lieu du territoire cède ou recherche. L'unité est celle de la
// ressource : c'est ce qui permet d'additionner les bilans.
export function ChampConnecteurs({
  valeur,
  onChange,
}: {
  valeur: Connecteur[]
  onChange: (connecteurs: Connecteur[]) => void
}) {
  const { data: types } = useTypesFlux()
  const remplacer = (rang: number, patch: Partial<Connecteur>) =>
    onChange(valeur.map((c, i) => (i === rang ? { ...c, ...patch } : c)))
  const unite = (ressource: string) => types?.find((t) => t.slug === ressource)?.unite_defaut ?? null

  return (
    <div className="connecteurs">
      {SENS.map(({ cle, titre, ajout }) => (
        <section key={cle} className={`connecteurs-${cle}`}>
          <h4>{titre}</h4>
          {valeur.map(
            (c, rang) =>
              c.sens === cle && (
                <div key={rang} className="connecteur">
                  <select
                    className="connecteur-ressource"
                    value={c.ressource}
                    aria-label="Ressource"
                    onChange={(e) => remplacer(rang, { ressource: e.target.value, unite: unite(e.target.value) })}
                  >
                    {!types?.some((t) => t.slug === c.ressource) && <option value={c.ressource}>{c.ressource}</option>}
                    {types?.map((t) => (
                      <option key={t.slug} value={t.slug}>
                        {t.libelle}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="lien-reset"
                    title="Retirer cette ressource"
                    aria-label="Retirer cette ressource"
                    onClick={() => onChange(valeur.filter((_, i) => i !== rang))}
                  >
                    ×
                  </button>
                  <input
                    className="connecteur-quantite"
                    key={c.quantite ?? ''}
                    type="number"
                    min={0}
                    step="any"
                    placeholder="?"
                    aria-label="Quantité"
                    defaultValue={c.quantite ?? ''}
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                    onBlur={(e) => {
                      const brut = e.currentTarget.value
                      const quantite = brut === '' ? null : Math.max(0, Number(brut))
                      if (quantite !== (c.quantite ?? null)) remplacer(rang, { quantite })
                    }}
                  />
                  <span className="connecteur-unite">{c.unite}</span>
                  <select
                    value={c.periode ?? 'an'}
                    aria-label="Période"
                    onChange={(e) => remplacer(rang, { periode: e.target.value as Connecteur['periode'] })}
                  >
                    {PERIODES.map((p) => (
                      <option key={p} value={p}>
                        /{p}
                      </option>
                    ))}
                  </select>
                </div>
              ),
          )}
          <select
            className="connecteur-ajout"
            value=""
            aria-label={ajout}
            onChange={(e) =>
              onChange([...valeur, { ressource: e.target.value, sens: cle, quantite: null, unite: unite(e.target.value), periode: 'an' }])
            }
          >
            <option value="">+ {ajout}…</option>
            {types
              ?.filter((t) => !valeur.some((c) => c.sens === cle && c.ressource === t.slug))
              .map((t) => (
                <option key={t.slug} value={t.slug}>
                  {t.libelle}
                </option>
              ))}
          </select>
        </section>
      ))}
    </div>
  )
}
