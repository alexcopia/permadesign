import { useQueryClient } from '@tanstack/react-query'

import { api, type Notation, type ScenarioDetail } from '../api/client'
import { useNotations } from '../api/hooks'

// Notation permacole complète (spec 12.17) : diagramme radial façon fleur
// (vocabulaire d'ombelles), panneau non modal, résultat persisté et horodaté.

const OMBELLES: { cle: string; libelle: string }[] = [
  { cle: 'biosource', libelle: 'Biosourcé' },
  { cle: 'climat', libelle: 'Climat' },
  { cle: 'localite', libelle: 'Localité' },
  { cle: 'biodiversite', libelle: 'Biodiversité' },
  { cle: 'sante_environnementale', libelle: 'Santé env.' },
  { cle: 'autosuffisance_alimentaire', libelle: 'Autosuff. alim.' },
  { cle: 'autonomie_energetique', libelle: 'Auton. énergie' },
  { cle: 'autonomie_eau', libelle: 'Auton. eau' },
  { cle: 'autonomie_technologique', libelle: 'Auton. techno.' },
  { cle: 'social', libelle: 'Social' },
  { cle: 'competences', libelle: 'Compétences' },
  { cle: 'permacircularite', libelle: 'Permacirc.' },
]

const VALEUR_NOTE: Record<string, number> = { A: 7, B: 6, C: 5, D: 4, E: 3, F: 2, G: 1 }

// Dégradé mono-teinte (clarté seulement) + lettre toujours affichée (spec 13.4).
function couleurNote(note: string): string {
  const v = VALEUR_NOTE[note] ?? 4
  const clarte = 85 - (v - 1) * 9
  return `hsl(110 30% ${clarte}%)`
}

function FleurOmbelles({ notation }: { notation: Notation }) {
  const centre = 150
  return (
    <svg viewBox="0 0 300 300" className="fleur-ombelles" role="img" aria-label="Fleur de l'habitat permacole">
      {OMBELLES.map((ombelle, i) => {
        const note = notation.notes[ombelle.cle]?.note ?? 'G'
        const valeur = VALEUR_NOTE[note] ?? 1
        const angle = (i * 30 - 90) * (Math.PI / 180)
        const longueur = 28 + valeur * 13
        const bx = centre + Math.cos(angle) * longueur
        const by = centre + Math.sin(angle) * longueur
        const lx = centre + Math.cos(angle) * 128
        const ly = centre + Math.sin(angle) * 128
        return (
          <g key={ombelle.cle}>
            <ellipse
              cx={centre + Math.cos(angle) * (longueur / 2)}
              cy={centre + Math.sin(angle) * (longueur / 2)}
              rx={longueur / 2}
              ry={10}
              transform={`rotate(${i * 30 - 90} ${centre + Math.cos(angle) * (longueur / 2)} ${centre + Math.sin(angle) * (longueur / 2)})`}
              fill={couleurNote(note)}
              stroke="hsl(110 30% 25%)"
              strokeWidth="0.6"
            />
            <text x={bx} y={by} textAnchor="middle" dominantBaseline="middle" className="fleur-note">
              {note}
            </text>
            <text x={lx} y={ly} textAnchor="middle" dominantBaseline="middle" className="fleur-libelle">
              {ombelle.libelle}
            </text>
          </g>
        )
      })}
      <circle cx={centre} cy={centre} r={14} fill="hsl(110 30% 30%)" />
    </svg>
  )
}

export function NotationPanel({ scenario }: { scenario: ScenarioDetail }) {
  const { data: notations } = useNotations(scenario.id)
  const queryClient = useQueryClient()
  const derniere = notations?.[0] ?? null

  return (
    <div>
      <h2>Notation permacole</h2>
      <button
        type="button"
        className="primaire"
        onClick={async () => {
          await api.noterScenario(scenario.id)
          queryClient.invalidateQueries({ queryKey: ['scenarios', scenario.id] })
        }}
      >
        Lancer la notation complète
      </button>
      {derniere ? (
        <>
          <FleurOmbelles notation={derniere} />
          <p className="hint">
            {new Date(derniere.timestamp).toLocaleString('fr-FR')} — modèle {derniere.modele} v
            {derniere.version} (épinglé)
          </p>
          {(notations ?? []).length > 1 && (
            <p className="hint">{notations!.length} notations persistées pour ce scénario.</p>
          )}
        </>
      ) : (
        <p className="placeholder">
          Aucune notation encore. Le résultat sera persisté, rattaché au scénario et au couple
          modèle/version.
        </p>
      )}
    </div>
  )
}
