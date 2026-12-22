import { type FormEvent, useLayoutEffect, useRef, useState } from 'react'

import type { Precipitations as Pluies } from '../api/client'
import { usePrecipitations, useSaisirPrecipitations } from '../api/hooks'
import {
  coller,
  graduations,
  type Grille,
  type Mensuelles,
  MOIS,
  moisIncoherents,
  referenceRetenue,
  SERIES,
  versGrille,
  versMensuelles,
} from '../utils/precipitations'
import { OrigineCaracterisation } from './OrigineCaracterisation'

const mm = (v: number, decimales = 0) => v.toLocaleString('fr-FR', { maximumFractionDigits: decimales })
const somme = (valeurs: number[]) => valeurs.reduce((s, v) => s + v, 0)

const HAUTEUR = 260
const MARGE = { haut: 12, droite: 4, bas: 24, gauche: 40 }
const ECART_BARRES = 2
const LARGEUR_BARRE_MAX = 24

// Barre posée sur l'axe, arrondie en haut.
function traceBarre(x: number, y: number, largeur: number, base: number): string {
  const r = Math.min(4, largeur / 2, base - y)
  return `M${x},${base}V${y + r}q0,${-r} ${r},${-r}H${x + largeur - r}q${r},0 ${r},${r}V${base}Z`
}

// Barres groupées par mois ; du plus clair au plus foncé, du courant au rare.
function GraphiquePluies({ pluies }: { pluies: Mensuelles }) {
  const cadre = useRef<HTMLDivElement>(null)
  const [largeur, setLargeur] = useState(640)
  const [survol, setSurvol] = useState<number | null>(null)
  useLayoutEffect(() => {
    const el = cadre.current
    if (!el) return
    const observateur = new ResizeObserver(() => setLargeur(el.clientWidth))
    observateur.observe(el)
    setLargeur(el.clientWidth)
    return () => observateur.disconnect()
  }, [])

  const niveaux = graduations(Math.max(...SERIES.flatMap((s) => pluies[s.cle])))
  const base = HAUTEUR - MARGE.bas
  const y = (v: number) => base - (v / niveaux[niveaux.length - 1]) * (base - MARGE.haut)
  const bande = Math.max(0, largeur - MARGE.gauche - MARGE.droite) / 12
  const barre = Math.max(1, Math.min(LARGEUR_BARRE_MAX, (bande * 0.82 - 2 * ECART_BARRES) / 3))
  const groupe = 3 * barre + 2 * ECART_BARRES
  const milieu = (i: number) => MARGE.gauche + (i + 0.5) * bande

  return (
    <figure className="pluie-graphique">
      <ul className="pluie-legende">
        {SERIES.map((s) => (
          <li key={s.cle} title={s.detail}>
            <span className={`pluie-cle ${s.cle}`} aria-hidden="true" />
            {s.libelle}
          </li>
        ))}
      </ul>
      <div ref={cadre} className="pluie-cadre" onPointerLeave={() => setSurvol(null)}>
        <svg width={largeur} height={HAUTEUR} role="group" aria-label="Pluie par mois, en millimètres">
          {niveaux.map((v) => (
            <g key={v} className={v === 0 ? 'pluie-axe' : 'pluie-grille'}>
              <line x1={MARGE.gauche} x2={largeur - MARGE.droite} y1={y(v)} y2={y(v)} />
              <text x={MARGE.gauche - 6} y={y(v)} dy="0.32em" textAnchor="end">
                {mm(v, 1)}
              </text>
            </g>
          ))}
          {MOIS.map((mois, i) => (
            <g key={mois}>
              <rect
                className={`pluie-mois${survol === i ? ' survol' : ''}`}
                x={milieu(i) - bande / 2}
                y={MARGE.haut}
                width={bande}
                height={base - MARGE.haut}
                tabIndex={0}
                role="img"
                aria-label={`${mois} : ${SERIES.map((s) => `${s.libelle.toLowerCase()} ${mm(pluies[s.cle][i], 1)} mm`).join(', ')}`}
                onPointerEnter={() => setSurvol(i)}
                onFocus={() => setSurvol(i)}
                onBlur={() => setSurvol(null)}
              />
              {SERIES.map((s, j) =>
                pluies[s.cle][i] > 0 ? (
                  <path
                    key={s.cle}
                    className={`pluie-barre ${s.cle}`}
                    d={traceBarre(milieu(i) - groupe / 2 + j * (barre + ECART_BARRES), y(pluies[s.cle][i]), barre, base)}
                  />
                ) : null,
              )}
              <text className="pluie-libelle-mois" x={milieu(i)} y={HAUTEUR - 6} textAnchor="middle">
                {bande >= 32 ? mois : mois[0].toUpperCase()}
              </text>
            </g>
          ))}
        </svg>
        {survol !== null && (
          <div
            className="pluie-infobulle"
            style={{ left: Math.min(Math.max(milieu(survol), 80), Math.max(80, largeur - 80)) }}
            aria-hidden="true"
          >
            <span>{MOIS[survol]}</span>
            {SERIES.map((s) => (
              <span key={s.cle} className="pluie-infobulle-ligne">
                <span className={`pluie-trait ${s.cle}`} />
                <strong>{mm(pluies[s.cle][survol], 1)} mm</strong> {s.libelle.toLowerCase()}
              </span>
            ))}
          </div>
        )}
      </div>
    </figure>
  )
}

// Tableau des douze mois ; en saisie quand `onSaisir` est fourni.
function TableauPluies({
  pluies,
  saisie,
  onSaisir,
}: {
  pluies: Mensuelles
  saisie?: Grille
  onSaisir?: (g: Grille) => void
}) {
  return (
    <table className="pluie-tableau">
      <thead>
        <tr>
          <th scope="col">mm</th>
          {SERIES.map((s) => (
            <th key={s.cle} scope="col" title={s.detail}>
              {s.libelle}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {MOIS.map((mois, i) => (
          <tr key={mois}>
            <th scope="row">{mois}</th>
            {SERIES.map((s, j) => (
              <td key={s.cle}>
                {saisie && onSaisir ? (
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    step="any"
                    required
                    aria-label={`${s.libelle}, ${mois} (mm)`}
                    value={saisie[s.cle][i]}
                    onChange={(e) =>
                      onSaisir({ ...saisie, [s.cle]: saisie[s.cle].map((v, k) => (k === i ? e.target.value : v)) })
                    }
                    onPaste={(e) => {
                      const g = coller(saisie, i, j, e.clipboardData.getData('text'))
                      if (!g) return
                      e.preventDefault()
                      onSaisir(g)
                    }}
                  />
                ) : (
                  mm(pluies[s.cle][i])
                )}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">Année</th>
          <td>{mm(somme(pluies.moyennes))}</td>
          {/* Douze mois rares de suite ne font pas une année rare. */}
          <td colSpan={2} />
        </tr>
      </tfoot>
    </table>
  )
}

function SaisiePluies({
  depart,
  enCours,
  erreur,
  onEnregistrer,
  onAnnuler,
}: {
  depart: Pluies
  enCours: boolean
  erreur: string | null
  onEnregistrer: (valeurs: Mensuelles & { reference: string }) => void
  onAnnuler: () => void
}) {
  const [grille, setGrille] = useState(() => versGrille(depart))
  const [reference, setReference] = useState(depart.origine === 'manuel' ? depart.reference : '')
  const pluies = versMensuelles(grille)
  const incoherents = moisIncoherents(versMensuelles(grille, NaN))
  const envoyer = (e: FormEvent) => {
    e.preventDefault()
    onEnregistrer({ ...pluies, reference: referenceRetenue(reference, depart) })
  }
  return (
    <form className="pluie-corps" onSubmit={envoyer}>
      <div className="pluie-gauche">
        <GraphiquePluies pluies={pluies} />
        <label className="pluie-reference">
          <span>Référence des données</span>
          <textarea
            rows={3}
            maxLength={2000}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="Ex. : station Météo-France d’Angers-Beaucouzé, 1991-2020 ; août et septembre corrigés à la main"
          />
        </label>
        <p className="hint">D’où viennent les valeurs, et celles que vous avez modifiées à la main.</p>
        {incoherents.length > 0 && (
          <p className="pluie-alerte">
            ⚠ À vérifier : la pluie devrait croître de la moyenne à la centennale ({incoherents.join(', ')}).
          </p>
        )}
        {erreur && <p className="erreur">{erreur}</p>}
        <div className="caracterisation-actions">
          <button type="button" className="lien-reset" onClick={onAnnuler}>
            Annuler
          </button>
          <button type="submit" disabled={enCours}>
            Enregistrer
          </button>
        </div>
      </div>
      <div>
        <TableauPluies pluies={pluies} saisie={grille} onSaisir={setGrille} />
        <p className="hint">Une colonne copiée d’un tableur se colle d’un coup.</p>
      </div>
    </form>
  )
}

// Pluies mensuelles du terrain (spec 11.4) : graphique, tableau et référence.
export function Precipitations({ terrainId, modifiable }: { terrainId: number; modifiable: boolean }) {
  const { data: pluies, isLoading, isError } = usePrecipitations(terrainId)
  const saisir = useSaisirPrecipitations(terrainId)
  const [edition, setEdition] = useState(false)
  if (isLoading || isError || !pluies) {
    return (
      <>
        <h2>Pluie par mois</h2>
        <p className={`placeholder${isLoading ? ' pluie-attente' : ''}`}>{isLoading ? 'Chargement…' : 'Précipitations indisponibles.'}</p>
      </>
    )
  }
  return (
    <>
      <h2>Pluie par mois</h2>
      {edition ? (
        <SaisiePluies
          depart={pluies}
          enCours={saisir.isPending}
          erreur={saisir.error ? (saisir.error instanceof Error ? saisir.error.message : 'Enregistrement impossible') : null}
          onAnnuler={() => {
            saisir.reset()
            setEdition(false)
          }}
          onEnregistrer={(v) => saisir.mutate(v, { onSuccess: () => setEdition(false) })}
        />
      ) : (
        <div className="pluie-corps">
          <div className="pluie-gauche">
            <GraphiquePluies pluies={pluies} />
            <p className="hint">
              Décennale, centennale : pluie du mois dépassée en moyenne une année sur 10, sur 100. Les averses, elles, se
              règlent sur les baissières.
            </p>
            <p className="pluie-source">
              <strong>Référence :</strong> {pluies.reference || 'non renseignée.'}
            </p>
            <OrigineCaracterisation
              valeur={pluies}
              estimation="Valeurs estimées d’après la carte Climat"
              modifiable={modifiable}
              enCours={saisir.isPending}
              onModifier={() => setEdition(true)}
              onReestimer={() => saisir.mutate(null)}
            />
          </div>
          <TableauPluies pluies={pluies} />
        </div>
      )}
    </>
  )
}
