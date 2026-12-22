import html2canvas from 'html2canvas'

import { COULEUR_FOND } from './iconRegistry'

// Classes des surcouches exclues de l'image : contrôles et messages transitoires
// (boutons de vue, bandeaux d'aide, bulles, relevé GPS, menu contextuel, saisie de commentaire, barre d'outils des annotations
// — le texte des annotations affichées, lui, figure sur l'image).
const CLASSES_EXCLUES = ['canvas-outils-vue', 'canvas-bandeau', 'canvas-bulle', 'coords-gps', 'annotation-barre', 'menu-contextuel', 'commentaire-flottant']

// Télécharge le rendu du canvas en PNG : le WebGL (grille, zones, éléments,
// flux) plus les surcouches HTML/SVG (annotations, échelle, boussole),
// rasterisées via html2canvas. Le canvas Pixi doit être créé avec
// `preserveDrawingBuffer` pour que son tampon soit lisible.
export async function telechargerCanvasPng(wrapper: HTMLElement, nom: string) {
  const rendu = await html2canvas(wrapper, {
    backgroundColor: `#${COULEUR_FOND.toString(16).padStart(6, '0')}`,
    scale: window.devicePixelRatio || 1,
    logging: false,
    ignoreElements: (el) => CLASSES_EXCLUES.some((c) => el.classList?.contains(c)),
  })
  rendu.toBlob((blob) => {
    if (!blob) return
    const url = URL.createObjectURL(blob)
    const lien = document.createElement('a')
    lien.href = url
    lien.download = `${(nom || 'scenario').replace(/[^\w-]+/g, '_')}.png`
    lien.click()
    URL.revokeObjectURL(url)
  }, 'image/png')
}

// Attend que Pixi ait redessiné (deux frames) — par ex. après avoir masqué les
// surcouches d'édition, avant de lire le tampon WebGL.
export const attendreRendu = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
