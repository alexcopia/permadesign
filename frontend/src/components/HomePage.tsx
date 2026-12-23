import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import type { Scenario, Terrain } from '../api/client'
import { useDefinirScenarioReference, useMe, useScenarios, useTerrains } from '../api/hooks'
import { BarreApplication, RechercheBarre } from '../cadre/BarreApplication'
import { CadreApplication } from '../cadre/CadreApplication'
import { trait, useEntreesMenuTerrains, VUES_ACCUEIL, type VueAccueil } from './menuTerrains'
import { NouveauScenarioModal } from './NouveauScenarioModal'
import { PartageModal } from './PartageModal'
import { PaysageTerrain } from './PaysageTerrain'
import { TerrainCreateModal } from './TerrainCreateModal'
import { type Echelle, estTerritoire } from '../utils/territoire'

const CLE_MENU = 'permacopia.menuDeplie'

function TerrainCard({ terrain, monTerrain }: { terrain: Terrain; monTerrain: boolean }) {
  const { data: scenarios } = useScenarios(terrain.id)
  const definirReference = useDefinirScenarioReference()
  const [nouveauOuvert, setNouveauOuvert] = useState(false)
  const [partage, setPartage] = useState<Scenario | null>(null)
  const territoire = estTerritoire(terrain)
  const fiche = territoire ? 'Voir la fiche du territoire' : 'Voir la fiche du terrain'
  // La carte d'un territoire en est l'entrée ; la fiche d'un terrain, la sienne.
  const carte = territoire ? (scenarios?.find((s) => s.est_reference) ?? scenarios?.[0]) : undefined

  return (
    <>
      <article className="terrain-card carte-domaine">
        <Link to={`/terrains/${terrain.id}`} className="carte-domaine-bandeau" title={fiche}>
          <PaysageTerrain id={terrain.id} />
          <span className="carte-domaine-proprio">{monTerrain ? (territoire ? 'Mon territoire' : 'Mon terrain') : 'Partagé'}</span>
        </Link>
        <div className="carte-domaine-corps">
          <div className="carte-domaine-tete">
            <div>
              <h3>
                <Link to={`/terrains/${terrain.id}`} title={fiche}>
                  <span className="code-terrain">{terrain.code}</span>
                  {terrain.nom}
                </Link>
              </h3>
            </div>
            <Link
              to={carte ? `/scenarios/${carte.id}` : `/terrains/${terrain.id}`}
              className="bouton-lien primaire"
              title={
                carte
                  ? 'Terrains, échanges, secteurs, continuités et communs du territoire'
                  : 'Délimitation, informations, climat et scénarios'
              }
            >
              {carte ? 'Ouvrir la carte' : territoire ? 'Voir le territoire' : 'Voir le terrain'}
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
                  <span className="badge-reference" title="Scénario de référence : repère de travail du terrain">
                    référence
                  </span>
                )}
                <span className="flexible" />
                {monTerrain && !scenario.est_reference && (
                  <button
                    type="button"
                    className="lien-partager"
                    onClick={() => definirReference.mutate(scenario.id)}
                    title="En faire le scénario de référence du terrain (repère de travail)"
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
            <button type="button" className="carte-domaine-nouveau" onClick={() => setNouveauOuvert(true)}>
              + Nouveau scénario…
            </button>
          )}
        </div>
      </article>
      {/* Hors de la carte : son survol (transform) et ses styles déformeraient les fenêtres. */}
      {partage && <PartageModal scenario={partage} onFermer={() => setPartage(null)} />}
      {nouveauOuvert && (
        <NouveauScenarioModal
          terrainId={terrain.id}
          depuisParDefaut={scenarios?.find((s) => s.est_reference)?.id ?? null}
          onFermer={() => setNouveauOuvert(false)}
        />
      )}
    </>
  )
}

export function HomePage() {
  const { data: me } = useMe()
  const { data: terrains, isLoading } = useTerrains()
  const [aCreer, setACreer] = useState<Echelle | null>(null)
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
  const correspond = (t: Terrain) =>
    !filtre || t.nom.toLowerCase().includes(filtre) || t.code.toLowerCase().includes(filtre)
  const mien = (t: Terrain) => t.owner_id === me?.id
  const territoires = (terrains ?? []).filter(estTerritoire)
  const mesTerritoires = territoires.filter(mien)
  const autresTerritoires = territoires.filter((t) => !mien(t))
  const parcelles = (terrains ?? []).filter((t) => !estTerritoire(t))
  const mesTerrains = parcelles.filter(mien)
  const autresTerrains = parcelles.filter((t) => !mien(t))
  const vueTerritoires = vue === 'territoires'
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
          filAriane={[{ libelle: vueTerritoires ? 'Mes territoires' : 'Mes terrains' }]}
          centre={
            <RechercheBarre valeur={recherche} onChange={setRecherche} placeholder={vueTerritoires ? 'Rechercher un territoire' : 'Rechercher un terrain'} />
          }
        />
      }
      actionPrincipale={
        <button
          type="button"
          className="menu-lateral-action"
          onClick={() => setACreer(vueTerritoires ? 'territoire' : 'terrain')}
          title={vueTerritoires ? 'Nouveau territoire' : 'Nouveau terrain'}
        >
          <span className="menu-lateral-icone">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 5v14M5 12h14" {...trait} strokeWidth={2.4} />
            </svg>
          </span>
          <span className="menu-lateral-libelle">{vueTerritoires ? 'Nouveau territoire' : 'Nouveau terrain'}</span>
        </button>
      }
      menu={menu}
    >
      <div className="home">
        <header className="accueil-entete">
          <div>
            <h1>{prenom ? `Bonjour ${prenom}` : 'Bonjour'}</h1>
            <p className="hint">
              {vueTerritoires
                ? 'Un territoire réunit des terrains sur une même carte : échanges, risques, continuités et communs.'
                : 'Choisissez un terrain pour concevoir ou faire évoluer ses scénarios.'}
            </p>
          </div>
          <div className="accueil-chiffres">
            <span>
              <strong>{mesTerrains.length}</strong> terrain
              {mesTerrains.length > 1 ? 's' : ''}
            </span>
            {territoires.length > 0 && (
              <span>
                <strong>{territoires.length}</strong> territoire
                {territoires.length > 1 ? 's' : ''}
              </span>
            )}
            <span>
              <strong>{autresTerrains.length}</strong> partagé
              {autresTerrains.length > 1 ? 's' : ''}
            </span>
          </div>
        </header>

        {isLoading && <p className="page-message">Chargement…</p>}

        {(vueTerritoires || (vue === 'tous' && territoires.length > 0)) && (
          <section className="home-section">
            <h2>Mes territoires</h2>
            {!isLoading && mesTerritoires.length === 0 && (
              <p className="placeholder">Aucun territoire pour l’instant : délimitez un domaine ou une commune.</p>
            )}
            <div className="terrain-grid">
              {mesTerritoires.filter(correspond).map((t) => (
                <TerrainCard key={t.id} terrain={t} monTerrain />
              ))}
            </div>
          </section>
        )}

        {vueTerritoires && autresTerritoires.length > 0 && (
          <section className="home-section">
            <h2>Partagés avec moi &amp; publics</h2>
            <div className="terrain-grid">
              {autresTerritoires.filter(correspond).map((t) => (
                <TerrainCard key={t.id} terrain={t} monTerrain={false} />
              ))}
            </div>
          </section>
        )}

        {(vue === 'tous' || vue === 'mes') && (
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

        {(vue === 'tous' || vue === 'partages') && autresTerrains.length > 0 && (
          <section className="home-section">
            <h2>Partagés avec moi &amp; publics</h2>
            <div className="terrain-grid">
              {autresTerrains.filter(correspond).map((terrain) => (
                <TerrainCard key={terrain.id} terrain={terrain} monTerrain={false} />
              ))}
            </div>
          </section>
        )}

        {aCreer && <TerrainCreateModal echelle={aCreer} onClose={() => setACreer(null)} />}
      </div>
    </CadreApplication>
  )
}
