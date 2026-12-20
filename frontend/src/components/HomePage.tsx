import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import type { Scenario, Terrain } from '../api/client'
import { useCreerScenario, useDefinirScenarioReference, useMe, useScenarios, useTerrains } from '../api/hooks'
import { BarreApplication, RechercheBarre } from '../cadre/BarreApplication'
import { CadreApplication } from '../cadre/CadreApplication'
import { trait, useEntreesMenuTerrains, VUES_ACCUEIL, type VueAccueil } from './menuTerrains'
import { PartageModal } from './PartageModal'
import { PaysageTerrain } from './PaysageTerrain'
import { TerrainCreateModal } from './TerrainCreateModal'

const CLE_MENU = 'permacopia.menuDeplie'

function TerrainCard({ terrain, monTerrain }: { terrain: Terrain; monTerrain: boolean }) {
  const { data: scenarios } = useScenarios(terrain.id)
  const creerScenario = useCreerScenario(terrain.id)
  const definirReference = useDefinirScenarioReference()
  const [nomScenario, setNomScenario] = useState('')
  const [partage, setPartage] = useState<Scenario | null>(null)

  return (
    <article className="terrain-card carte-domaine">
      <Link to={`/terrains/${terrain.id}`} className="carte-domaine-bandeau" title="Voir la fiche du terrain">
        <PaysageTerrain id={terrain.id} />
        <span className="carte-domaine-proprio">{monTerrain ? 'Mon terrain' : 'Partagé'}</span>
      </Link>
      <div className="carte-domaine-corps">
        <div className="carte-domaine-tete">
          <div>
            <h3>
              <Link to={`/terrains/${terrain.id}`} title="Voir la fiche du terrain">
                {terrain.nom}
              </Link>
            </h3>
            <p className="coords">
              {terrain.ancrage_lat.toFixed(4)}, {terrain.ancrage_lon.toFixed(4)} · cellule{' '}
              {terrain.taille_cellule_m} m
            </p>
          </div>
          <Link
            to={`/terrains/${terrain.id}`}
            className="bouton-lien primaire"
            title="Délimitation, informations, climat et scénarios du terrain"
          >
            Voir le terrain
          </Link>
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
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (nomScenario.trim()) {
                creerScenario.mutate(nomScenario.trim(), {
                  onSuccess: () => setNomScenario(''),
                })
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
  const [params] = useSearchParams()
  const vueUrl = params.get('vue') as VueAccueil | null
  const vue: VueAccueil = vueUrl && VUES_ACCUEIL.includes(vueUrl) ? vueUrl : 'tous'
  const menu = useEntreesMenuTerrains(vue)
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
      menu={menu}
    >
      <div className="home">
        <header className="accueil-entete">
          <div>
            <h1>{prenom ? `Bonjour ${prenom}` : 'Bonjour'}</h1>
            <p className="hint">Choisissez un terrain pour concevoir ou faire évoluer ses scénarios.</p>
          </div>
          <div className="accueil-chiffres">
            <span>
              <strong>{mesTerrains.length}</strong> terrain
              {mesTerrains.length > 1 ? 's' : ''}
            </span>
            <span>
              <strong>{autresTerrains.length}</strong> partagé
              {autresTerrains.length > 1 ? 's' : ''}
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
