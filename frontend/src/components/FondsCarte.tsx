import { useState } from 'react'
import { TileLayer } from 'react-leaflet'

import { BasculeCadastre } from '../canvas/BasculeCadastre'
import { useUIStore } from '../state/uiStore'
import { TUILES_CADASTRE } from '../utils/cadastre'

// Fonds des cartes de situation (Leaflet), et calque du cadastre par-dessus.

const wmts = (couche: string, format: string) =>
  `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${couche}` +
  `&STYLE=normal&TILEMATRIXSET=PM&FORMAT=${format}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`

const IGN = '&copy; IGN – Géoplateforme'
const FONDS = {
  osm: {
    nom: 'Plan OpenStreetMap',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; les contributeurs <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  },
  plan: { nom: 'Plan IGN', url: wmts('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'image/png'), attribution: IGN },
  photo: { nom: 'Photo aérienne', url: wmts('ORTHOIMAGERY.ORTHOPHOTOS', 'image/jpeg'), attribution: IGN },
}
export type Fond = keyof typeof FONDS

export const ZOOM_MAX_CARTE = 20

// Fond choisi, mémorisé séparément pour chaque carte (`carte`).
export function useFond(carte: string, defaut: Fond): [Fond, (f: Fond) => void] {
  const cle = `permadesign.fond.${carte}`
  const [fond, setFond] = useState<Fond>(() => {
    const garde = localStorage.getItem(cle)
    return garde !== null && garde in FONDS ? (garde as Fond) : defaut
  })
  return [
    fond,
    (f) => {
      localStorage.setItem(cle, f)
      setFond(f)
    },
  ]
}

// À placer dans le MapContainer.
export function CouchesFond({ fond }: { fond: Fond }) {
  const cadastre = useUIStore((s) => s.afficherCadastre)
  const opacite = useUIStore((s) => s.opaciteCadastre)
  const { url, attribution } = FONDS[fond]
  return (
    <>
      <TileLayer key={fond} url={url} attribution={attribution} maxZoom={ZOOM_MAX_CARTE} maxNativeZoom={19} />
      {cadastre && (
        <TileLayer
          url={TUILES_CADASTRE}
          attribution="Cadastre : DGFiP, IGN"
          maxZoom={ZOOM_MAX_CARTE}
          maxNativeZoom={19}
          opacity={opacite}
          zIndex={2}
        />
      )}
    </>
  )
}

// Au-dessus de la carte, hors du MapContainer : un clic ici n'y pose pas de point.
export function ChoixFond({ fond, onChange }: { fond: Fond; onChange: (f: Fond) => void }) {
  return (
    <div className="choix-fond">
      <select className="canvas-hud-btn" value={fond} onChange={(e) => onChange(e.target.value as Fond)} aria-label="Fond de carte">
        {Object.entries(FONDS).map(([code, f]) => (
          <option key={code} value={code}>
            {f.nom}
          </option>
        ))}
      </select>
      <BasculeCadastre />
    </div>
  )
}
