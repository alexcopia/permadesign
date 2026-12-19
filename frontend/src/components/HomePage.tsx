import { useState } from 'react'
import { Link } from 'react-router-dom'

import type { Scenario, Terrain } from '../api/client'
import { useCreerScenario, useDefinirScenarioReference, useMe, useScenarios, useTerrains } from '../api/hooks'
import { BarreApplication, RechercheBarre } from '../cadre/BarreApplication'
import { CadreApplication } from '../cadre/CadreApplication'
import { PartageModal } from './PartageModal'
import { PaysageTerrain } from './PaysageTerrain'
import { TerrainCreateModal } from './TerrainCreateModal'

type VueAccueil = 'tous' | 'mes' | 'partages'

const CLE_MENU = 'permacopia.menuDeplie'

const trait = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

const ICONE_TOUS = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 9 12 4l9 5-9 5z" {...trait} />
    <path d="m3 14 9 5 9-5" {...trait} />
  </svg>
)
const ICONE_MES = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 11 12 5l8 6v8H4z" {...trait} />
    <path d="M10 19v-5h4v5" {...trait} />
  </svg>
)
const ICONE_PARTAGES = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="9" cy="9" r="3" {...trait} />
    <circle cx="17" cy="10" r="2.5" {...trait} />
    <path
      d="M3.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5M14.5 15.2c.8-.5 1.6-.7 2.5-.7 2 0 3.6 1.2 4 3.5"
      {...trait}
    />
  </svg>
)

function TerrainCard({ terrain, monTerrain }: { terrain: Terrain; monTerrain: boolean }) {
  const { data: scenarios } = useScenarios(terrain.id)
  const creerScenario = useCreerScenario(terrain.id)
  const definirReference = useDefinirScenarioReference()
  const [nomScenario, setNomScenario] = useState('')
  const [partage, setPartage] = useState<Scenario | null>(null)
  const reference = scenarios?.find((s) => s.est_reference) ?? scenarios?.[0]

  return (
    <article className="terrain-card carte-domaine">
      <div className="carte-domaine-bandeau">
        <PaysageTerrain id={terrain.id} />
        <span className="carte-domaine-proprio">{monTerrain ? 'Mon terrain' : 'Partagé'}</span>
      </div>
      <div className="carte-domaine-corps">
        <div className="carte-domaine-tete">
          <div>
            <h3>{terrain.nom}</h3>
            <p className="coords">
              {terrain.ancrage_lat.toFixed(4)}, {terrain.ancrage_lon.toFixed(4)} · cellule{' '}
              {terrain.taille_cellule_m} m
            </p>
          </div>
          {reference && (
            <Link
              to={`/scenarios/${reference.id}`}
              className="bouton-lien primaire"
              title={`Ouvrir « ${reference.nom} »`}
            >
              Ouvrir
            </Link>
          )}
        </div>
        <ul className="scenario-list">
          {(scenarios ?? []).map((scenario) => (
            <li key={scenario.id}>
              <span
                className={`scenario-puce${scenario.est_reference ? ' reference' : ''}`}
                aria-hidden="true"
                title={scenario.est_reference ? 'Scénario de référence' : undefined}
              >
                {scenario.est_reference ? '★' : '•'}
              </span>
              <Link to={`/scenarios/${scenario.id}`}>{scenario.nom}</Link>
              {scenario.visibilite === 'public' && <span className="badge-public">public</span>}
              {scenario.est_reference && (
                <span className="badge-reference" title="Scénario de référence : le seul exporté vers l’ERP">
                  référence
                </span>
              )}
              <span className="flexible" />
              {monTerrain && !scenario.est_reference && (
                <button
                  type="button"
                  className="lien-partager"
                  onClick={() => definirReference.mutate(scenario.id)}
                  title="En faire le scénario de référence du terrain (le seul exporté vers l’ERP)"
                >
                  ☆ Référence
                </button>
              )}
              {monTerrain && (
                <button
                  type="button"
                  className="lien-partager"
                  onClick={() => setPartage(scenario)}
                  title="Partager ce scénario"
                >
                  Partager
                </button>
              )}
            </li>
          ))}
          {scenarios?.length === 0 && <li className="placeholder">Aucun scénario.</li>}
        </ul>
        {monTerrain && (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (nomScenario.trim()) {
                  creerScenario.mutate(nomScenario.trim(), { onSuccess: () => setNomScenario('') })
                }
              }}
            >
              <input
                value={nomScenario}
                onChange={(e) => setNomScenario(e.target.value)}
                placeholder="Nom du nouveau scénario"
              />
              <button type="submit" disabled={!nomScenario.trim() || creerScenario.isPending}>
                Créer un scénario
              </button>
            </form>
            <Link
              to={`/terrains/${terrain.id}/limites`}
              className="lien-partager carte-domaine-limites"
              title="Ajuster le contour de la parcelle sur le relief réel (propriétaire)"
            >
              Limites du terrain
            </Link>
          </>
        )}
      </div>
      {partage && <PartageModal scenario={partage} onFermer={() => setPartage(null)} />}
    </article>
  )
}

export function HomePage() {
  const { data: me } = useMe()
  const { data: terrains, isLoading } = useTerrains()
  const [modalOuverte, setModalOuverte] = useState(false)
  const [vue, setVue] = useState<VueAccueil>('tous')
  const [recherche, setRecherche] = useState('')
  const [menuDeplie, setMenuDeplie] = useState(() => localStorage.getItem(CLE_MENU) !== '0')

  const basculerMenu = () =>
    setMenuDeplie((d) => {
      localStorage.setItem(CLE_MENU, d ? '0' : '1')
      return !d
    })

  const filtre = recherche.trim().toLowerCase()
  const correspond = (t: Terrain) => !filtre || t.nom.toLowerCase().includes(filtre)
  const mesTerrains = (terrains ?? []).filter((t) => t.owner_id === me?.id)
  const autresTerrains = (terrains ?? []).filter((t) => t.owner_id !== me?.id)
  const prenom = (me?.nom ?? '').trim().split(/\s+/)[0]

  return (
    <CadreApplication
      application="permadesign"
      menuDeplie={menuDeplie}
      barre={
        <BarreApplication
          application="permadesign"
          onMenu={basculerMenu}
          titreMenu={menuDeplie ? 'Réduire le menu' : 'Déplier le menu'}
          filAriane={[{ libelle: 'Mes terrains' }]}
          centre={
            <RechercheBarre valeur={recherche} onChange={setRecherche} placeholder="Rechercher un terrain" />
          }
        />
      }
      actionPrincipale={
        <button
          type="button"
          className="menu-lateral-action"
          onClick={() => setModalOuverte(true)}
          title="Nouveau terrain"
        >
          <span className="menu-lateral-icone">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 5v14M5 12h14" {...trait} strokeWidth={2.4} />
            </svg>
          </span>
          <span className="menu-lateral-libelle">Nouveau terrain</span>
        </button>
      }
      menu={[
        {
          cle: 'tous',
          libelle: 'Tous les terrains',
          icone: ICONE_TOUS,
          actif: vue === 'tous',
          onClick: () => setVue('tous'),
        },
        {
          cle: 'mes',
          libelle: 'Mes terrains',
          icone: ICONE_MES,
          actif: vue === 'mes',
          badge: mesTerrains.length,
          onClick: () => setVue('mes'),
        },
        {
          cle: 'partages',
          libelle: 'Partagés & publics',
          icone: ICONE_PARTAGES,
          actif: vue === 'partages',
          badge: autresTerrains.length,
          onClick: () => setVue('partages'),
        },
      ]}
    >
      <div className="home">
        <header className="accueil-entete">
          <div>
            <h1>{prenom ? `Bonjour ${prenom}` : 'Bonjour'}</h1>
            <p className="hint">Choisissez un terrain pour concevoir ou faire évoluer ses scénarios.</p>
          </div>
          <div className="accueil-chiffres">
            <span>
              <strong>{mesTerrains.length}</strong> terrain{mesTerrains.length > 1 ? 's' : ''}
            </span>
            <span>
              <strong>{autresTerrains.length}</strong> partagé{autresTerrains.length > 1 ? 's' : ''}
            </span>
          </div>
        </header>

        {isLoading && <p className="page-message">Chargement…</p>}

        {vue !== 'partages' && (
          <section className="home-section">
            {/* Création d'un terrain : action principale du menu latéral. */}
            <h2>Mes terrains</h2>
            {!isLoading && mesTerrains.length === 0 && (
              <p className="placeholder">Aucun terrain pour l’instant — créez-en un.</p>
            )}
            <div className="terrain-grid">
              {mesTerrains.filter(correspond).map((terrain) => (
                <TerrainCard key={terrain.id} terrain={terrain} monTerrain />
              ))}
            </div>
          </section>
        )}

        {vue !== 'mes' && autresTerrains.length > 0 && (
          <section className="home-section">
            <h2>Partagés avec moi &amp; publics</h2>
            <div className="terrain-grid">
              {autresTerrains.filter(correspond).map((terrain) => (
                <TerrainCard key={terrain.id} terrain={terrain} monTerrain={false} />
              ))}
            </div>
          </section>
        )}

        {modalOuverte && <TerrainCreateModal onClose={() => setModalOuverte(false)} />}
      </div>
    </CadreApplication>
  )
}
