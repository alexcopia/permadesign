import 'leaflet/dist/leaflet.css'

import { Fragment, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CircleMarker,
  MapContainer,
  Polygon,
  useMap,
  useMapEvents,
} from 'react-leaflet'

import { api, type ResultatGeocodage, type TerrainCreate } from '../api/client'
import { useCreerTerrain, useTerrains } from '../api/hooks'
import { codeTerrainValide } from '../utils/codeTerrain'
import { grilleVersGps } from '../utils/geo'
import { type Echelle, estTerritoire } from '../utils/territoire'
import { ChampCodeTerrain } from './ChampCodeTerrain'
import { ChoixFond, CouchesFond, useFond, ZOOM_MAX_CARTE } from './FondsCarte'

type Mode = 'point' | 'parcelle'

interface PositionCible {
  lat: number
  lon: number
  cle: number // incrémenté pour déclencher un recentrage (recherche ou saisie manuelle)
}

function ClicCarte({ onClic }: { onClic: (lat: number, lon: number) => void }) {
  useMapEvents({
    click: (e) => onClic(e.latlng.lat, e.latlng.lng),
  })
  return null
}

function RecentrerCarte({ cible }: { cible: PositionCible | null }) {
  const map = useMap()
  useEffect(() => {
    if (cible) map.flyTo([cible.lat, cible.lon], Math.max(map.getZoom(), 13))
  }, [cible, map])
  return null
}

// Contours des terrains existants, sur lesquels la carte s'ouvre, pour délimiter un territoire autour d'eux.
function TerrainsExistants() {
  const { data: terrains } = useTerrains()
  const map = useMap()
  const contours = useMemo(
    () =>
      (terrains ?? [])
        .filter((t) => !estTerritoire(t) && (t.contour?.length ?? 0) >= 3)
        .map((t) => ({
          id: t.id,
          points: t.contour!.map(([x, y]) => {
            const { lat, lon } = grilleVersGps({ x, y }, t)
            return [lat, lon] as [number, number]
          }),
        })),
    [terrains],
  )
  useEffect(() => {
    const points = contours.flatMap((c) => c.points)
    if (points.length > 0) map.fitBounds(points, { padding: [30, 30], maxZoom: 15 })
  }, [contours, map])
  return contours.map(({ id, points }) => (
    <Fragment key={id}>
      <Polygon
        positions={points}
        pathOptions={{ color: '#4d4b45', weight: 1.5, fillColor: '#a7a59c', fillOpacity: 0.5 }}
        interactive={false}
      />
      {/* De loin, un terrain n'est plus qu'un point. */}
      <CircleMarker center={points[0]} radius={4} pathOptions={{ color: '#4d4b45', fillOpacity: 0.8 }} interactive={false} />
    </Fragment>
  ))
}

export function TerrainCreateModal({ echelle, onClose }: { echelle: Echelle; onClose: () => void }) {
  const creerTerrain = useCreerTerrain()
  const territoire = echelle === 'territoire'
  const navigate = useNavigate()

  const [nom, setNom] = useState('')
  const [code, setCode] = useState('')
  const [mode, setMode] = useState<Mode>('parcelle')
  const [latStr, setLatStr] = useState('')
  const [lonStr, setLonStr] = useState('')
  // Sommets de la parcelle en GPS [lat, lon].
  const [sommets, setSommets] = useState<[number, number][]>([])
  const [cible, setCible] = useState<PositionCible | null>(null)
  const [recherche, setRecherche] = useState('')
  const [resultats, setResultats] = useState<ResultatGeocodage[] | null>(null)
  const [rechercheEnCours, setRechercheEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [fond, setFond] = useFond('creation', 'osm')

  const lat = Number.parseFloat(latStr)
  const lon = Number.parseFloat(lonStr)
  const pointValide =
    Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
  const parcelleValide = sommets.length >= 3

  const definirPoint = (nouvelleLat: number, nouvelleLon: number, recentrer: boolean) => {
    setLatStr(nouvelleLat.toFixed(6))
    setLonStr(nouvelleLon.toFixed(6))
    if (recentrer) {
      setCible((c) => ({ lat: nouvelleLat, lon: nouvelleLon, cle: (c?.cle ?? 0) + 1 }))
    }
  }

  const clicCarte = (clicLat: number, clicLon: number) => {
    if (mode === 'point') {
      definirPoint(clicLat, clicLon, false)
    } else {
      setSommets((s) => [...s, [clicLat, clicLon]])
    }
  }

  const lancerRecherche = async () => {
    if (!recherche.trim()) return
    setRechercheEnCours(true)
    setErreur(null)
    try {
      setResultats(await api.geocoder(recherche.trim()))
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Erreur de géocodage')
    } finally {
      setRechercheEnCours(false)
    }
  }

  const creer = () => {
    if (!nom.trim()) return
    const data: TerrainCreate =
      mode === 'parcelle'
        ? { nom: nom.trim(), code: code || null, echelle, contour_gps: sommets }
        : { nom: nom.trim(), echelle, code: code || null, ancrage_lat: lat, ancrage_lon: lon }
    creerTerrain.mutate(data, {
      // Terrain créé (relief importé) : ajustement des limites sur la 3D.
      // Territoire : sa carte s'ouvre sur le choix des terrains à y intégrer.
      onSuccess: async (terrain) => {
        if (!territoire) {
          onClose()
          navigate(`/terrains/${terrain.id}/limites`)
          return
        }
        const carte = await api.creerScenario(terrain.id, { nom: 'Carte du territoire' }).catch(() => null)
        onClose()
        navigate(carte ? `/scenarios/${carte.id}?integrer=1` : `/terrains/${terrain.id}?integrer=1`)
      },
      onError: (e) => setErreur(e instanceof Error ? e.message : 'Erreur de création'),
    })
  }

  const peutCreer =
    Boolean(nom.trim()) &&
    (!code || codeTerrainValide(code)) &&
    (mode === 'parcelle' ? parcelleValide : pointValide) &&
    !creerTerrain.isPending

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>{territoire ? 'Nouveau territoire' : 'Nouveau terrain'}</h2>

        <label>
          {territoire ? 'Nom du territoire' : 'Nom du terrain'}
          <input value={nom} onChange={(e) => setNom(e.target.value)} placeholder={territoire ? 'Domaine, commune, bassin versant…' : 'Mon terrain'} />
        </label>
        <ChampCodeTerrain nom={nom} code={code} onChange={setCode} suivreNom />

        {!territoire && (
        <div className="bascule mode-terrain">
          <button
            type="button"
            className={mode === 'parcelle' ? 'actif' : ''}
            onClick={() => setMode('parcelle')}
          >
            Tracer la parcelle
          </button>
          <button
            type="button"
            className={mode === 'point' ? 'actif' : ''}
            onClick={() => setMode('point')}
          >
            Point d'ancrage
          </button>
        </div>
        )}

        <div className="geocode-row">
          <input
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                lancerRecherche()
              }
            }}
            placeholder="Rechercher une adresse ou un lieu…"
          />
          <button type="button" onClick={lancerRecherche} disabled={rechercheEnCours}>
            {rechercheEnCours ? '…' : 'Rechercher'}
          </button>
        </div>
        {resultats && (
          <ul className="geocode-resultats">
            {resultats.length === 0 && <li className="placeholder">Aucun résultat.</li>}
            {resultats.map((r, i) => (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => {
                    definirPoint(r.lat, r.lon, true)
                    setResultats(null)
                  }}
                >
                  {r.nom}
                </button>
              </li>
            ))}
          </ul>
        )}

        <p className="hint">
          {territoire
            ? `Cliquez sur la carte pour délimiter le territoire (${sommets.length} sommet${
                sommets.length > 1 ? 's' : ''
              }, 3 minimum). Vos terrains figurent en gris : ceux que la limite englobe vous seront proposés.`
            : mode === 'parcelle'
            ? `Cliquez sur la carte pour poser les sommets de la parcelle (${sommets.length} posé${
                sommets.length > 1 ? 's' : ''
              }, 3 minimum). La grille du terrain épousera cette forme.`
            : 'Cliquez sur la carte, saisissez des coordonnées, ou recherchez un lieu.'}
        </p>

        <div className="carte-choix">
        <ChoixFond fond={fond} onChange={setFond} />
        <MapContainer center={[46.6, 2.4]} zoom={5} maxZoom={ZOOM_MAX_CARTE} className="map-picker">
          <CouchesFond fond={fond} />
          {territoire && <TerrainsExistants />}
          <ClicCarte onClic={clicCarte} />
          <RecentrerCarte cible={cible} />
          {mode === 'point' && pointValide && (
            <CircleMarker
              center={[lat, lon]}
              radius={8}
              pathOptions={{ color: '#3c5c36', fillColor: '#5d8a54', fillOpacity: 0.9 }}
            />
          )}
          {mode === 'parcelle' && sommets.length > 0 && (
            <>
              <Polygon
                positions={sommets}
                pathOptions={{ color: '#3c5c36', fillColor: '#5d8a54', fillOpacity: 0.35 }}
              />
              {sommets.map((s, i) => (
                <CircleMarker
                  key={i}
                  center={s}
                  radius={5}
                  pathOptions={{ color: '#3c5c36', fillColor: '#fdfbf5', fillOpacity: 1 }}
                />
              ))}
            </>
          )}
        </MapContainer>
        </div>

        {mode === 'parcelle' ? (
          <div className="parcelle-actions">
            <button
              type="button"
              onClick={() => setSommets((s) => s.slice(0, -1))}
              disabled={sommets.length === 0}
            >
              Annuler le dernier point
            </button>
            <button
              type="button"
              onClick={() => setSommets([])}
              disabled={sommets.length === 0}
            >
              Effacer le tracé
            </button>
          </div>
        ) : (
          <div className="coord-row">
            <label>
              Latitude
              <input
                value={latStr}
                onChange={(e) => setLatStr(e.target.value)}
                onBlur={() => pointValide && definirPoint(lat, lon, true)}
                placeholder="47.6866"
              />
            </label>
            <label>
              Longitude
              <input
                value={lonStr}
                onChange={(e) => setLonStr(e.target.value)}
                onBlur={() => pointValide && definirPoint(lat, lon, true)}
                placeholder="-0.8724"
              />
            </label>
          </div>
        )}

        {erreur && <p className="erreur">{erreur}</p>}

        <div className="modal-actions">
          <button type="button" onClick={onClose}>
            Annuler
          </button>
          <button type="button" className="primaire" onClick={creer} disabled={!peutCreer}>
            {creerTerrain.isPending ? 'Création…' : territoire ? 'Créer le territoire' : 'Créer le terrain'}
          </button>
        </div>
      </div>
    </div>
  )
}
