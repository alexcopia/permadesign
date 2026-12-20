import 'leaflet/dist/leaflet.css'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { CircleMarker, MapContainer, Polygon, TileLayer, useMap } from 'react-leaflet'
import { Link, useParams } from 'react-router-dom'

import type { Scenario, Terrain } from '../api/client'
import {
  useClimat,
  useDefinirScenarioReference,
  useMe,
  useRelief,
  useScenarios,
  useTerrain,
} from '../api/hooks'
import { BarreApplication } from '../cadre/BarreApplication'
import { CadreApplication } from '../cadre/CadreApplication'
import { useUIStore } from '../state/uiStore'
import { formatterGps, grilleVersGps, localVersGps, type PointLocal } from '../utils/geo'
import {
  aire,
  contourLocal,
  libelleDirection,
  lireRelief,
  longueurCote,
  longueurRonde,
  perimetre,
} from '../utils/mesuresTerrain'
import type { SystemeUnites } from '../state/uiStore'
import { formatterLongueurM, formatterSurfaceM2 } from '../utils/unites'
import { trait, urlVue, useEntreesMenuTerrains } from './menuTerrains'
import { DescriptionScenarioModal } from './DescriptionScenarioModal'
import { LibelleTerrain } from './LibelleTerrain'
import { NouveauScenarioModal } from './NouveauScenarioModal'
import { PartageModal } from './PartageModal'
import { PaysageTerrain } from './PaysageTerrain'
import { TerrainSettingsModal } from './TerrainSettingsModal'

// Fiche d'un terrain : vue intermédiaire entre l'accueil (cartes des terrains)
// et l'édition d'un scénario. Délimitation, situation sur photo aérienne,
// informations brutes (surface, GPS, relief), climat et liste des scénarios.

const CLE_MENU = 'permacopia.menuDeplie'

// Photographies aériennes IGN (Géoplateforme, WMTS public, France).
const URL_ORTHO =
  'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS' +
  '&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/jpeg&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}'

const LIBELLES_SOURCE: Record<string, string> = {
  lidar_hd: 'LiDAR HD (IGN)',
  rge_alti: 'RGE ALTI (IGN)',
  mixte: 'LiDAR HD complété RGE ALTI',
  mock: 'Relief simulé',
}

const ICONE_FICHE = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 6.5 9 4l6 2.5L20 4v13.5L15 20l-6-2.5L4 20z" {...trait} />
    <path d="M9 4v13.5M15 6.5V20" {...trait} />
  </svg>
)
const ICONE_LIMITES = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 7 11 4l8 5-2 10-11-2z" {...trait} strokeDasharray="3 2.4" />
    <circle cx="11" cy="4" r="1.6" {...trait} />
    <circle cx="17" cy="19" r="1.6" {...trait} />
  </svg>
)

// --- Plan de délimitation (SVG, nord en haut, cotes des côtés) ----------------

function PlanParcelle({ points, unites }: { points: PointLocal[]; unites: SystemeUnites }) {
  const L = 360
  const H = 260
  const marge = 34
  const est = points.map((p) => p.est)
  const nord = points.map((p) => p.nord)
  const [e0, e1, n0, n1] = [Math.min(...est), Math.max(...est), Math.min(...nord), Math.max(...nord)]
  const echelle = Math.min(
    (L - 2 * marge) / Math.max(e1 - e0, 1e-6),
    (H - 2 * marge) / Math.max(n1 - n0, 1e-6),
  )
  const cx = (L - (e1 - e0) * echelle) / 2
  const cy = (H - (n1 - n0) * echelle) / 2
  const ecran = (p: PointLocal) => ({ x: cx + (p.est - e0) * echelle, y: cy + (n1 - p.nord) * echelle })
  const sommets = points.map(ecran)
  const per = perimetre(points)
  // Cotes des côtés assez longs (au plus 12 côtés pour rester lisible).
  const cotes =
    points.length > 12
      ? []
      : points
          .map((p, i) => {
            const q = points[(i + 1) % points.length]
            const longueur = longueurCote(p, q)
            const a = sommets[i]
            const b = sommets[(i + 1) % points.length]
            return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, longueur }
          })
          .filter((c) => c.longueur > per * 0.06)
  const metresEchelle = longueurRonde((L * 0.3) / echelle)
  return (
    <svg className="plan-parcelle" viewBox={`0 0 ${L} ${H}`} role="img" aria-label="Plan de la parcelle">
      <defs>
        <pattern id="plan-quadrillage" width="18" height="18" patternUnits="userSpaceOnUse">
          <path d="M18 0H0V18" fill="none" stroke="#d9cfb8" strokeWidth="0.6" />
        </pattern>
      </defs>
      <rect width={L} height={H} fill="url(#plan-quadrillage)" />
      <polygon
        points={sommets.map((s) => `${s.x},${s.y}`).join(' ')}
        fill="rgba(93, 138, 84, 0.28)"
        stroke="#3f6a37"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {sommets.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r="3" fill="#fdfbf6" stroke="#3f6a37" strokeWidth="1.5" />
      ))}
      {cotes.map((c, i) => (
        <text key={i} x={c.x} y={c.y} className="plan-cote" textAnchor="middle" dominantBaseline="middle">
          {formatterLongueurM(c.longueur, unites)}
        </text>
      ))}
      {/* Nord */}
      <g transform={`translate(${L - 22} 26)`}>
        <path d="M0 -14 6 6 0 2 -6 6z" fill="#2f2a22" />
        <text y="18" textAnchor="middle" className="plan-nord">
          N
        </text>
      </g>
      {/* Échelle */}
      <g transform={`translate(14 ${H - 16})`}>
        <path d={`M0 0h${metresEchelle * echelle}`} stroke="#2f2a22" strokeWidth="2.5" />
        <path d={`M0 -4v8M${metresEchelle * echelle} -4v8`} stroke="#2f2a22" strokeWidth="1.5" />
        <text x={(metresEchelle * echelle) / 2} y="-7" textAnchor="middle" className="plan-cote">
          {formatterLongueurM(metresEchelle, unites)}
        </text>
      </g>
    </svg>
  )
}

// --- Situation sur photo aérienne -----------------------------------------------

// Cadre la parcelle une fois la carte dimensionnée (le conteneur suit la grille).
function CadrerParcelle({ contour }: { contour: [number, number][] }) {
  const carte = useMap()
  useEffect(() => {
    if (contour.length < 3) return
    carte.invalidateSize()
    carte.fitBounds(contour, { padding: [50, 50], maxZoom: 19 })
  }, [carte, contour])
  return null
}

function CarteSituation({ terrain }: { terrain: Terrain }) {
  const contour = useMemo(
    () =>
      (terrain.contour ?? []).map(([x, y]) => {
        const g = grilleVersGps({ x, y }, terrain)
        return [g.lat, g.lon] as [number, number]
      }),
    [terrain],
  )
  const centre: [number, number] = [terrain.ancrage_lat, terrain.ancrage_lon]
  return (
    <div className="carte-situation-cadre">
      <MapContainer
        key={terrain.id}
        className="carte-situation"
        center={centre}
        zoom={18}
        maxZoom={20}
        scrollWheelZoom={false}
      >
        <CadrerParcelle contour={contour} />
        <TileLayer
          url={URL_ORTHO}
          maxZoom={20}
          maxNativeZoom={19}
          attribution="&copy; IGN – Géoplateforme"
        />
        {contour.length >= 3 ? (
          <Polygon
            positions={contour}
            pathOptions={{ color: '#f6dc9a', weight: 2.5, fillColor: '#5d8a54', fillOpacity: 0.18 }}
          />
        ) : (
          <CircleMarker
            center={centre}
            radius={8}
            pathOptions={{ color: '#f6dc9a', fillColor: '#5d8a54', fillOpacity: 0.9 }}
          />
        )}
      </MapContainer>
      {/* Médaillon : position du terrain à l'échelle de la commune. */}
      <MapContainer
        className="carte-situation-medaillon"
        center={centre}
        zoom={12}
        zoomControl={false}
        attributionControl={false}
        dragging={false}
        scrollWheelZoom={false}
        doubleClickZoom={false}
        touchZoom={false}
        keyboard={false}
      >
        <TileLayer url={URL_ORTHO} maxNativeZoom={19} />
        <CircleMarker
          center={centre}
          radius={6}
          pathOptions={{ color: '#fffdf6', weight: 2, fillColor: '#c07b3a', fillOpacity: 1 }}
        />
      </MapContainer>
    </div>
  )
}

// --- Fiche : informations brutes et climat --------------------------------------

function Info({ libelle, valeur, detail }: { libelle: string; valeur: ReactNode; detail?: string }) {
  return (
    <div className="fiche-info">
      <dt>{libelle}</dt>
      <dd>
        {valeur}
        {detail && <span className="fiche-info-detail">{detail}</span>}
      </dd>
    </div>
  )
}

// « le nord », « l’est », « l’ouest »…
const avecArticle = (direction: string) => (/^[eo]/.test(direction) ? `l’${direction}` : `le ${direction}`)

const nombre = (v: number, decimales = 0) =>
  v.toLocaleString('fr-FR', { minimumFractionDigits: decimales, maximumFractionDigits: decimales })

function FicheInformations({ terrain }: { terrain: Terrain }) {
  const unites = useUIStore((s) => s.unites)
  const { data: relief, isLoading: reliefEnCours } = useRelief(terrain.id)
  const contour = useMemo(() => contourLocal(terrain), [terrain])
  const lecture = useMemo(() => (relief ? lireRelief(relief, contour) : null), [relief, contour])
  // Centre de la parcelle (moyenne des sommets), sinon point d'ancrage.
  const centre = contour
    ? localVersGps(
        {
          est: contour.reduce((s, p) => s + p.est, 0) / contour.length,
          nord: contour.reduce((s, p) => s + p.nord, 0) / contour.length,
        },
        terrain,
      )
    : { lat: terrain.ancrage_lat, lon: terrain.ancrage_lon }

  return (
    <dl className="fiche-infos">
      <Info
        libelle="Surface"
        valeur={contour ? formatterSurfaceM2(aire(contour), unites) : '—'}
        detail={contour ? `${nombre(aire(contour) / 10000, 2)} ha` : 'Parcelle non délimitée'}
      />
      <Info
        libelle="Périmètre"
        valeur={contour ? formatterLongueurM(perimetre(contour), unites) : '—'}
        detail={contour ? `${contour.length} sommets` : undefined}
      />
      <Info libelle="Position GPS" valeur={formatterGps(centre)} detail="Centre de la parcelle (WGS84)" />
      <Info
        libelle="Altitude"
        valeur={
          lecture ? `${nombre(lecture.altMin)} – ${nombre(lecture.altMax)} m` : reliefEnCours ? '…' : '—'
        }
        detail={
          lecture
            ? `Dénivelé ${nombre(lecture.altMax - lecture.altMin, 1)} m · moyenne ${nombre(lecture.altMoyenne)} m`
            : relief === null
              ? 'Relief non importé'
              : undefined
        }
      />
      <Info
        libelle="Pente moyenne"
        valeur={lecture ? `${nombre(lecture.penteMoyennePct, 1)} %` : '—'}
        detail={
          lecture
            ? lecture.expositionDeg === null
              ? 'Terrain plat'
              : `Descend vers ${avecArticle(libelleDirection(lecture.expositionDeg))}`
            : undefined
        }
      />
      <Info
        libelle="Relief"
        valeur={relief ? (LIBELLES_SOURCE[relief.mnt.source] ?? relief.mnt.source) : '—'}
        detail={
          relief
            ? `Pas ${nombre(relief.mnt.pas_m, 1)} m · importé le ${new Date(relief.mnt.importe_le).toLocaleDateString('fr-FR')}`
            : undefined
        }
      />
      <Info
        libelle="Grille de conception"
        valeur={`Cellule ${formatterLongueurM(terrain.taille_cellule_m, unites)}`}
        detail={`Orientation ${nombre(terrain.rotation_deg)}° par rapport au nord`}
      />
    </dl>
  )
}

function FicheClimat({ terrainId }: { terrainId: number }) {
  const { data: climat, isLoading, isError } = useClimat(terrainId)
  if (isLoading) return <p className="placeholder">Chargement…</p>
  if (isError || !climat) return <p className="placeholder">Climat indisponible.</p>
  return (
    <>
      <div className="climat-zone">
        <span className="climat-pastille">{climat.code_koppen}</span>
        <div>
          <strong>{climat.zone}</strong>
          <span className="fiche-info-detail">Köppen {climat.code_koppen}</span>
        </div>
      </div>
      <dl className="fiche-infos compact">
        <Info libelle="Rusticité" valeur={`Zone ${climat.rusticite_usda}`} detail="USDA" />
        <Info
          libelle="Température"
          valeur={`${nombre(climat.temperature_moyenne_c, 1)} °C`}
          detail="Moyenne annuelle"
        />
        <Info libelle="Précipitations" valeur={`${nombre(climat.precipitations_mm)} mm`} detail="Par an" />
        <Info libelle="Gel" valeur={`${climat.jours_de_gel} j`} detail="Jours par an" />
      </dl>
      {climat.source === 'estimation' && (
        <p className="hint climat-source">Valeurs estimées d’après la position et l’altitude du terrain.</p>
      )}
    </>
  )
}

// --- Scénarios -------------------------------------------------------------------

function TuileScenario({
  scenario,
  monTerrain,
  onPartager,
  onDeriver,
  onDecrire,
}: {
  scenario: Scenario
  monTerrain: boolean
  onPartager: () => void
  onDeriver: () => void
  onDecrire: () => void
}) {
  const definirReference = useDefinirScenarioReference()
  return (
    <li className={`tuile-scenario${scenario.est_reference ? ' reference' : ''}`}>
      <Link
        to={`/scenarios/${scenario.id}`}
        className="tuile-scenario-corps"
        title={`Ouvrir « ${scenario.nom} »`}
      >
        <span className="tuile-scenario-embleme" aria-hidden="true">
          {scenario.est_reference ? '★' : scenario.nom.trim().charAt(0).toUpperCase() || '•'}
        </span>
        <span className="tuile-scenario-texte">
          <span className="tuile-scenario-nom">{scenario.nom}</span>
          <span className="tuile-scenario-description" title={scenario.description ?? undefined}>
            {scenario.description || 'Sans description'}
          </span>
        </span>
        <span className="tuile-scenario-badges">
          {scenario.derniere_version && (
            <span className="version-badge" title="Dernière version enregistrée">
              v{scenario.derniere_version}
            </span>
          )}
          {scenario.est_reference && (
            <span className="badge-reference" title="Scénario de référence : le seul exporté vers l’ERP">
              référence
            </span>
          )}
          {scenario.visibilite === 'public' && <span className="badge-public">public</span>}
        </span>
      </Link>
      <div className="tuile-scenario-actions">
        <Link to={`/scenarios/${scenario.id}`} className="bouton-lien primaire">
          Ouvrir
        </Link>
        <button
          type="button"
          onClick={onDeriver}
          title="Nouveau scénario à partir de celui-ci (instantané immuable pris d’office)"
        >
          Dériver…
        </button>
        <span className="flexible" />
        {monTerrain && !scenario.est_reference && (
          <button
            type="button"
            className="icone"
            onClick={() => definirReference.mutate(scenario.id)}
            title="En faire le scénario de référence du terrain (le seul exporté vers l’ERP)"
          >
            ☆
          </button>
        )}
        {monTerrain && (
          <button type="button" className="icone" onClick={onDecrire} title="Nom et description">
            ✎
          </button>
        )}
        {monTerrain && (
          <button type="button" onClick={onPartager} title="Partager ce scénario">
            Partager
          </button>
        )}
      </div>
    </li>
  )
}

function NouveauScenario({ onOuvrir }: { onOuvrir: () => void }) {
  return (
    <li className="tuile-scenario nouveau">
      <button type="button" onClick={onOuvrir} title="Initial (terrain vide) ou dérivé d’un scénario existant">
        <span className="tuile-scenario-embleme" aria-hidden="true">
          +
        </span>
        Nouveau scénario…
      </button>
    </li>
  )
}

// --- Page ------------------------------------------------------------------------

export function TerrainPage() {
  const terrainId = Number(useParams().terrainId)
  const { data: me } = useMe()
  const { data: terrain, isLoading, isError } = useTerrain(terrainId)
  const { data: scenarios } = useScenarios(terrainId)
  const unites = useUIStore((s) => s.unites)
  const [menuDeplie, setMenuDeplie] = useState(() => localStorage.getItem(CLE_MENU) !== '0')
  const [partage, setPartage] = useState<Scenario | null>(null)
  // Fenêtre « nouveau scénario » : undefined = fermée, sinon scénario de départ (null = terrain vide).
  const [nouveauDepuis, setNouveauDepuis] = useState<number | null | undefined>(undefined)
  const [aDecrire, setADecrire] = useState<Scenario | null>(null)
  const [parametresOuverts, setParametresOuverts] = useState(false)
  const menuTerrains = useEntreesMenuTerrains(null)

  const monTerrain = terrain != null && terrain.owner_id === me?.id
  const contour = useMemo(() => (terrain ? contourLocal(terrain) : null), [terrain])
  const reference = scenarios?.find((s) => s.est_reference) ?? scenarios?.[0]

  const basculerMenu = () =>
    setMenuDeplie((d) => {
      localStorage.setItem(CLE_MENU, d ? '0' : '1')
      return !d
    })

  const menu = [
    ...menuTerrains,
    {
      cle: 'fiche',
      libelle: 'Fiche du terrain',
      icone: ICONE_FICHE,
      actif: true,
      vers: `/terrains/${terrainId}`,
    },
    ...(monTerrain
      ? [
          {
            cle: 'limites',
            libelle: 'Limites du terrain',
            icone: ICONE_LIMITES,
            vers: `/terrains/${terrainId}/limites`,
          },
        ]
      : []),
  ]

  return (
    <CadreApplication
      application="permadesign"
      menuDeplie={menuDeplie}
      menu={menu}
      barre={
        <BarreApplication
          application="permadesign"
          onMenu={basculerMenu}
          titreMenu={menuDeplie ? 'Réduire le menu' : 'Déplier le menu'}
          filAriane={[
            { libelle: monTerrain ? 'Mes terrains' : 'Terrains', vers: urlVue(monTerrain ? 'mes' : 'tous') },
            {
              libelle: <LibelleTerrain terrain={terrain} />,
              titre: terrain ? `${terrain.code} — ${terrain.nom}` : undefined,
              extensible: true,
            },
          ]}
        />
      }
    >
      {isLoading && <p className="page-message">Chargement…</p>}
      {isError && <p className="page-message">Terrain introuvable ou inaccessible.</p>}
      {terrain && (
        <div className="fiche-terrain">
          <header className="fiche-terrain-entete">
            <PaysageTerrain id={terrain.id} />
            <div className="fiche-terrain-titre">
              <span className="carte-domaine-proprio">{monTerrain ? 'Mon terrain' : 'Partagé'}</span>
              <h1>
                <span className="code-terrain grand">{terrain.code}</span>
                {terrain.nom}
              </h1>
              <p>
                {contour ? formatterSurfaceM2(aire(contour), unites) : 'Parcelle non délimitée'} ·{' '}
                {scenarios?.length ?? 0} scénario{(scenarios?.length ?? 0) > 1 ? 's' : ''}
              </p>
            </div>
            <div className="fiche-terrain-actions">
              {monTerrain && (
                <>
                  <button type="button" onClick={() => setParametresOuverts(true)}>
                    Paramètres
                  </button>
                  <Link to={`/terrains/${terrain.id}/limites`} className="bouton-lien">
                    Limites du terrain
                  </Link>
                </>
              )}
              {reference && (
                <Link
                  to={`/scenarios/${reference.id}`}
                  className="bouton-lien primaire"
                  title={`Ouvrir « ${reference.nom} »`}
                >
                  Ouvrir {reference.est_reference ? 'la référence' : 'le scénario'}
                </Link>
              )}
            </div>
          </header>

          <div className="fiche-terrain-grille">
            <section className="fiche-carte plan">
              <h2>Délimitation</h2>
              {contour ? (
                <PlanParcelle points={contour} unites={unites} />
              ) : (
                <p className="placeholder">
                  Ce terrain n’a pas de contour de parcelle.
                  {monTerrain && (
                    <>
                      {' '}
                      <Link to={`/terrains/${terrain.id}/limites`}>Tracer les limites</Link>
                    </>
                  )}
                </p>
              )}
            </section>
            <section className="fiche-carte situation">
              <h2>Situation</h2>
              <CarteSituation terrain={terrain} />
            </section>
            <section className="fiche-carte climat">
              <h2>Climat</h2>
              <FicheClimat terrainId={terrain.id} />
            </section>
          </div>

          <section className="fiche-terrain-scenarios">
            <h2>Scénarios</h2>
            <ul className="tuiles-scenarios">
              {(scenarios ?? []).map((s) => (
                <TuileScenario
                  key={s.id}
                  scenario={s}
                  monTerrain={monTerrain}
                  onPartager={() => setPartage(s)}
                  onDeriver={() => setNouveauDepuis(s.id)}
                  onDecrire={() => setADecrire(s)}
                />
              ))}
              {monTerrain && <NouveauScenario onOuvrir={() => setNouveauDepuis(reference?.id ?? null)} />}
            </ul>
            {scenarios?.length === 0 && !monTerrain && <p className="placeholder">Aucun scénario visible.</p>}
          </section>

          <section className="fiche-carte infos">
            <h2>Informations</h2>
            <FicheInformations terrain={terrain} />
          </section>
        </div>
      )}
      {partage && <PartageModal scenario={partage} onFermer={() => setPartage(null)} />}
      {nouveauDepuis !== undefined && terrain && (
        <NouveauScenarioModal
          terrainId={terrain.id}
          depuisParDefaut={nouveauDepuis}
          onFermer={() => setNouveauDepuis(undefined)}
        />
      )}
      {aDecrire && <DescriptionScenarioModal scenario={aDecrire} onFermer={() => setADecrire(null)} />}
      {parametresOuverts && terrain && (
        <TerrainSettingsModal terrain={terrain} onClose={() => setParametresOuverts(false)} />
      )}
    </CadreApplication>
  )
}
