import 'leaflet/dist/leaflet.css'

import { useEffect, useState } from 'react'
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet'

import { api, type ResultatGeocodage } from '../api/client'
import { useCreerTerrain } from '../api/hooks'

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

  const [nom, setNom] = useState('')
  const [latStr, setLatStr] = useState('')
  const [lonStr, setLonStr] = useState('')
  const [cible, setCible] = useState<PositionCible | null>(null)
  const [recherche, setRecherche] = useState('')
  const [resultats, setResultats] = useState<ResultatGeocodage[] | null>(null)
  const [rechercheEnCours, setRechercheEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const lat = Number.parseFloat(latStr)
  const lon = Number.parseFloat(lonStr)
  const positionValide =
    Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180

  const definirPosition = (nouvelleLat: number, nouvelleLon: number, recentrer: boolean) => {
    setLatStr(nouvelleLat.toFixed(6))
    setLonStr(nouvelleLon.toFixed(6))
    if (recentrer) {
      setCible((c) => ({ lat: nouvelleLat, lon: nouvelleLon, cle: (c?.cle ?? 0) + 1 }))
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
    if (!nom.trim() || !positionValide) return
    creerTerrain.mutate(
      { nom: nom.trim(), ancrage_lat: lat, ancrage_lon: lon },
      {
        onSuccess: onClose,
        onError: (e) => setErreur(e instanceof Error ? e.message : 'Erreur de création'),
      },
    )
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Nouveau terrain</h2>

        <label>
          Nom du terrain
          <input value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Mon terrain" />
        </label>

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
                    definirPosition(r.lat, r.lon, true)
                    setResultats(null)
                  }}
                >
                  {r.nom}
                </button>
              </li>
            ))}
          </ul>
        )}

        <MapContainer center={[46.6, 2.4]} zoom={5} className="map-picker">
          <TileLayer
            attribution='&copy; les contributeurs <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <ClicCarte onClic={(clicLat, clicLon) => definirPosition(clicLat, clicLon, false)} />
          <RecentrerCarte cible={cible} />
          {positionValide && (
            <CircleMarker
              center={[lat, lon]}
              radius={8}
              pathOptions={{ color: '#3c5c36', fillColor: '#5d8a54', fillOpacity: 0.9 }}
            />
          )}
        </MapContainer>

        <div className="coord-row">
          <label>
            Latitude
            <input
              value={latStr}
              onChange={(e) => setLatStr(e.target.value)}
              onBlur={() => positionValide && definirPosition(lat, lon, true)}
              placeholder="47.6866"
            />
          </label>
          <label>
            Longitude
            <input
              value={lonStr}
              onChange={(e) => setLonStr(e.target.value)}
              onBlur={() => positionValide && definirPosition(lat, lon, true)}
              placeholder="-0.8724"
            />
          </label>
        </div>

        {erreur && <p className="erreur">{erreur}</p>}

        <div className="modal-actions">
          <button type="button" onClick={onClose}>
            Annuler
          </button>
          <button
            type="button"
            className="primaire"
            onClick={creer}
            disabled={!nom.trim() || !positionValide || creerTerrain.isPending}
          >
            Créer le terrain
          </button>
        </div>
      </div>
    </div>
  )
}
