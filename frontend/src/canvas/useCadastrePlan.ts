import { Texture } from 'pixi.js'
import { type RefObject, useEffect, useMemo, useState } from 'react'

import type { Terrain } from '../api/client'
import { useImageCadastre } from '../state/imageCadastre'
import { useUIStore } from '../state/uiStore'
import { abordsDuTerrain, type DemandeCadastre, demandePourVue, empriseLocale } from '../utils/cadastre'
import { grilleVersLocal } from '../utils/geo'
import { calculerEmprise, contourParcelle, sommetsSol } from './emprise'
import { type Camera, ECHELLE_PLAN, ecranVersMonde } from './projection'

const PAUSE_MS = 300 // laisse finir le geste avant de demander une autre image

// Cadastre du plan 2D : l'image suit la vue, pour rester nette de près comme de loin.
export function useCadastrePlan(terrain: Terrain | undefined, camera: Camera, wrapperRef: RefObject<HTMLElement | null>) {
  const actif = useUIStore((s) => s.afficherCadastre)
  const [demande, setDemande] = useState<DemandeCadastre | null>(null)

  useEffect(() => {
    if (!actif || !terrain) return
    const attente = setTimeout(() => {
      const w = wrapperRef.current
      if (!w?.clientWidth || !w.clientHeight) return
      const coins = [
        { x: 0, y: 0 },
        { x: w.clientWidth, y: 0 },
        { x: 0, y: w.clientHeight },
        { x: w.clientWidth, y: w.clientHeight },
      ]
      const vue = empriseLocale(coins.map((p) => grilleVersLocal(ecranVersMonde(p, camera), terrain)))
      const contour = contourParcelle(terrain.contour)
      const abords = abordsDuTerrain(sommetsSol(contour, calculerEmprise(contour)), terrain)
      const pxParM = (ECHELLE_PLAN * camera.zoom) / terrain.taille_cellule_m
      setDemande((actuelle) => demandePourVue(vue, abords, pxParM, actuelle))
    }, PAUSE_MS)
    return () => clearTimeout(attente)
  }, [actif, terrain, camera, wrapperRef])

  const chargee = useImageCadastre(terrain, actif ? demande : null)
  const cadastre = useMemo(
    () => chargee && { texture: Texture.from(chargee.image, true), emprise: chargee.demande.emprise },
    [chargee],
  )
  useEffect(() => () => cadastre?.texture.destroy(true), [cadastre])
  return cadastre
}
