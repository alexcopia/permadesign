import 'leaflet/dist/leaflet.css'

import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CircleMarker,
  MapContainer,
  Polygon,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet'

import { api, type ResultatGeocodage, type TerrainCreate } from '../api/client'
import { useCreerTerrain } from '../api/hooks'
import { codeTerrainValide } from '../utils/codeTerrain'
import { ChampCodeTerrain } from './ChampCodeTerrain'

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

export function TerrainCreateModal({ onClose }: { onClose: () => void }) {
  const creerTerrain = useCreerTerrain()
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
        ? { nom: nom.trim(), code: code || null, contour_gps: sommets }
        : { nom: nom.trim(), code: code || null, ancrage_lat: lat, ancrage_lon: lon }
    creerTerrain.mutate(data, {
      // Terrain créé (relief importé) : ajustement des limites sur la 3D.
      onSuccess: (terrain) => {
        onClose()
        navigate(`/terrains/${terrain.id}/limites`)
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
        <h2>Nouveau terrain</h2>

        <label>
          Nom du terrain
          <input value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Mon terrain" />
        </label>
        <ChampCodeTerrain nom={nom} code={code} onChange={setCode} suivreNom />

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
          {mode === 'parcelle'
            ? `Cliquez sur la carte pour poser les sommets de la parcelle (${sommets.length} posé${
                sommets.length > 1 ? 's' : ''
              }, 3 minimum). La grille du terrain épousera cette forme.`
            : 'Cliquez sur la carte, saisissez des coordonnées, ou recherchez un lieu.'}
        </p>

        <MapContainer center={[46.6, 2.4]} zoom={5} className="map-picker">
          <TileLayer
            attribution='&copy; les contributeurs <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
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
            Créer le terrain
          </button>
        </div>
      </div>
    </div>
  )
}
