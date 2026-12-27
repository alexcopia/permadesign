import { useEffect, useState } from 'react'

import type { Terrain } from '../api/client'
import { type DemandeCadastre, urlCadastre } from '../utils/cadastre'
import { useUIStore } from './uiStore'

export interface ImageCadastre {
  demande: DemandeCadastre
  image: HTMLImageElement
}

// Image du cadastre pour cette demande (null : calque masqué). Pendant un chargement, la
// précédente reste en place : elle connaît son emprise. `etatCadastre` dit où l'on en est.
export function useImageCadastre(terrain: Terrain | undefined, demande: DemandeCadastre | null): ImageCadastre | null {
  const [chargee, setChargee] = useState<ImageCadastre | null>(null)
  const setEtat = useUIStore((s) => s.setEtatCadastre)
  const url = terrain && demande ? urlCadastre(demande, terrain) : null

  useEffect(() => {
    if (!url || !demande) return
    let actuel = true
    const image = new Image()
    image.crossOrigin = 'anonymous' // sans quoi WebGL refuse l'image
    image.onload = () => {
      if (!actuel) return
      setChargee({ demande, image })
      setEtat('pret')
    }
    image.onerror = () => actuel && setEtat('indisponible')
    setEtat('chargement')
    image.src = url
    return () => {
      actuel = false
    }
    // `url` résume le terrain et la demande.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, setEtat])

  return url ? chargee : null
}
