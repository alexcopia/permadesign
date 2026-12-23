import { type ReactNode, useEffect, useRef, useState } from 'react'

import { api, type Indicateurs, type ScenarioDetail } from '../api/client'
import { type PanneauLateral, useUIStore } from '../state/uiStore'
import { ZONE_SOL } from '../utils/sols'

// Barre de « ressources » au-dessus de la carte, façon jeu de construction :
// compteurs iconographiés des indicateurs clés du scénario (spec 12.16), du
// bilan déblai / remblai des ouvrages et des signalements. Chaque compteur
// ouvre le panneau correspondant ; le détail s'affiche en carte au survol.

const DELAI_INDICATEURS_MS = 700

function useIndicateurs(scenario: ScenarioDetail): Indicateurs | null {
  const [indicateurs, setIndicateurs] = useState<Indicateurs | null>(null)
  const sequenceRef = useRef(0)
  const derniereRef = useRef(-1)
  useEffect(() => {
    const minuterie = setTimeout(async () => {
      const sequence = ++sequenceRef.current
      try {
        const resultat = await api.indicateurs(scenario.id, sequence)
        // Séquencement : une réponse plus ancienne que la dernière affichée est ignorée.
        if (resultat.sequence > derniereRef.current) {
          derniereRef.current = resultat.sequence
          setIndicateurs(resultat)
        }
      } catch {
        // Indicateurs indisponibles : les compteurs restent en attente.
      }
    }, DELAI_INDICATEURS_MS)
    return () => clearTimeout(minuterie)
  }, [scenario])
  return indicateurs
}

const nombre = (v: number, decimales = 0) => v.toLocaleString('fr-FR', { maximumFractionDigits: decimales })

const trait = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

const ICONES: Record<string, ReactNode> = {
  elements: (
    <>
      <path d="M12 4 19 8v8l-7 4-7-4V8z" {...trait} />
      <path d="M5 8l7 4 7-4M12 12v8" {...trait} />
    </>
  ),
  financier: (
    <>
      <ellipse cx="12" cy="7" rx="6.5" ry="2.8" {...trait} />
      <path
        d="M5.5 7v5c0 1.6 2.9 2.8 6.5 2.8s6.5-1.2 6.5-2.8V7M5.5 12v5c0 1.6 2.9 2.8 6.5 2.8s6.5-1.2 6.5-2.8v-5"
        {...trait}
      />
    </>
  ),
  ecologique: (
    <>
      <path d="M6 19c0-8 5-13 13-13 0 8-5 13-13 13z" {...trait} />
      <path d="M6 19 14 11" {...trait} />
    </>
  ),
  autonomie: (
    <>
      <path d="M12 4a8 8 0 1 0 8 8" {...trait} />
      <path d="M12 8v4l3 2M17 3.5l3 .5-.5 3" {...trait} />
    </>
  ),
  travail: (
    <>
      <path d="M5 20 15 10M13 6l5 5 2-2-5-5z" {...trait} />
    </>
  ),
  rendement: (
    <>
      <path d="M5 11h14l-1.5 8.5h-11z" {...trait} />
      <path d="M8 11c0-3 1.5-5.5 4-6.5M16 11c0-2-1-4-3-5" {...trait} />
    </>
  ),
  terre: (
    <>
      <path d="M3 18h18" {...trait} />
      <path d="M5 18c1.5-4 4-7 7-7s5.5 3 7 7" {...trait} />
      <path d="M12 4v4M10 6l2 2 2-2" {...trait} />
    </>
  ),
  echanges: (
    <>
      <path d="M4 9h13M14 5.5 17.5 9 14 12.5" {...trait} />
      <path d="M20 16H7M10 12.5 6.5 16 10 19.5" {...trait} />
    </>
  ),
  signalements: (
    <>
      <path d="M12 4 21 19H3z" {...trait} />
      <path d="M12 10v4M12 16.5v.5" {...trait} />
    </>
  ),
}

export function Compteur({
  icone,
  teinte,
  valeur,
  libelle,
  detail,
  panneau,
  alerte = false,
}: {
  icone: string
  teinte: string
  valeur: ReactNode
  libelle: string
  detail: ReactNode
  panneau?: PanneauLateral
  alerte?: boolean
}) {
  const setPanneau = useUIStore((s) => s.setPanneau)
  const panneauxMasques = useUIStore((s) => s.panneauxMasques)
  const basculerPanneaux = useUIStore((s) => s.basculerPanneaux)
  return (
    <button
      type="button"
      className={`compteur-ressource${alerte ? ' alerte' : ''}`}
      onClick={() => {
        if (!panneau) return
        if (panneauxMasques) basculerPanneaux()
        setPanneau(panneau)
      }}
      aria-label={`${libelle} : ${typeof valeur === 'string' ? valeur : ''}`}
    >
      <span className="compteur-pastille" style={{ background: teinte }}>
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          {ICONES[icone]}
        </svg>
      </span>
      <span className="compteur-valeur">{valeur}</span>
      <span className="infobulle-carte" role="tooltip">
        <strong>{libelle}</strong>
        {detail}
      </span>
    </button>
  )
}

export function BarreRessources({ scenario, nbSignalements }: { scenario: ScenarioDetail; nbSignalements: number }) {
  const indicateurs = useIndicateurs(scenario)
  const attente = '…'
  const ouvrages = scenario.elements.filter((e) => e.modele_terrain)
  const deblai = ouvrages.reduce((s, e) => s + (e.modele_terrain?.deblai_m3 ?? 0), 0)
  const remblai = ouvrages.reduce((s, e) => s + (e.modele_terrain?.remblai_m3 ?? 0), 0)
  const solde = deblai - remblai

  return (
    <div className="barre-ressources" aria-label="Ressources du scénario">
      <Compteur
        icone="elements"
        teinte="#8a7556"
        valeur={nombre(scenario.elements.filter((e) => e.type_catalogue !== ZONE_SOL).length)}
        libelle="Éléments"
        detail={<span>{scenario.flux.length} flux entre éléments</span>}
        panneau="calques"
      />
      <Compteur
        icone="financier"
        teinte="#b88a2e"
        valeur={indicateurs ? `${nombre(indicateurs.financier)} €` : attente}
        libelle="Financier"
        detail={<span>Coût / valeur estimé du design (indicateur léger)</span>}
        panneau="tableau_bord"
      />
      <Compteur
        icone="ecologique"
        teinte="#5d8a54"
        valeur={indicateurs ? indicateurs.ecologique : attente}
        libelle="Écologique"
        detail={<span>Note écologique (A meilleure → E)</span>}
        panneau="tableau_bord"
      />
      <Compteur
        icone="autonomie"
        teinte="#3d6b99"
        valeur={indicateurs ? `${Math.round(indicateurs.autonomie * 100)} %` : attente}
        libelle="Autonomie"
        detail={<span>Part des besoins couverts par le site</span>}
        panneau="tableau_bord"
      />
      <Compteur
        icone="travail"
        teinte="#8b6a3e"
        valeur={indicateurs ? `${nombre(indicateurs.temps_travail_h_an)} h/an` : attente}
        libelle="Temps de travail"
        detail={<span>Entretien annuel estimé</span>}
        panneau="tableau_bord"
      />
      <Compteur
        icone="rendement"
        teinte="#7a9a3a"
        valeur={indicateurs ? `${nombre(indicateurs.rendement_kg_an)} kg/an` : attente}
        libelle="Rendement agrégé"
        detail={<span>Production annuelle estimée</span>}
        panneau="tableau_bord"
      />
      {ouvrages.length > 0 && (
        <Compteur
          icone="terre"
          teinte="#a0603a"
          valeur={
            <>
              <span className="valeur-deblai">−{nombre(deblai, 1)}</span>
              <span className="valeur-remblai">+{nombre(remblai, 1)}</span>
              <span className="valeur-unite">m³</span>
            </>
          }
          libelle="Terrassements"
          detail={
            <>
              <span>
                Déblai {nombre(deblai, 1)} m³ · remblai {nombre(remblai, 1)} m³ (volumes en place)
              </span>
              <span>
                {Math.abs(solde) < 0.05
                  ? 'Équilibré'
                  : solde > 0
                    ? `Excédent ${nombre(solde, 1)} m³ à évacuer ou réemployer`
                    : `Apport ${nombre(-solde, 1)} m³ nécessaire`}
              </span>
              <span className="hint">{ouvrages.length} ouvrage(s) modèlent le terrain</span>
            </>
          }
        />
      )}
      <span className="flexible" />
      <Compteur
        icone="signalements"
        teinte={nbSignalements > 0 ? '#3d6b99' : '#8d8577'}
        valeur={nombre(nbSignalements)}
        libelle="Signalements"
        detail={<span>Signalements en attente de traitement</span>}
        panneau="signalements"
        alerte={nbSignalements > 0}
      />
    </div>
  )
}
