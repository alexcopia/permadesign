// Registre des textures rasterisées pour Pixi : chaque tuile SVG est rasterisée
// dans la COULEUR demandée (clé = slug|couleur) puis mise en cache. La
// rasterisation est asynchrone (chargement d'une image SVG) ; les abonnés sont
// notifiés lorsqu'une nouvelle texture est prête, pour redessiner le canevas.

import { Texture as TexturePixi } from 'pixi.js'

import { svgTexture, texture } from './textures'

const TAILLE = 160

const cache = new Map<string, TexturePixi>()
const promesses = new Map<string, Promise<void>>()
const abonnes = new Set<() => void>()

function cle(slug: string, couleur: string): string {
  return `${slug}|${couleur.toLowerCase()}`
}

function rasteriser(slug: string, couleur: string): Promise<void> {
  const k = cle(slug, couleur)
  const existante = promesses.get(k)
  if (existante) return existante
  const t = texture(slug)
  if (!t) return Promise.resolve()
  const p = new Promise<void>((resolve) => {
    const url = URL.createObjectURL(
      new Blob([svgTexture(t, couleur, TAILLE)], { type: 'image/svg+xml' }),
    )
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = TAILLE
      canvas.height = TAILLE
      canvas.getContext('2d')!.drawImage(img, 0, 0, TAILLE, TAILLE)
      URL.revokeObjectURL(url)
      const tex = TexturePixi.from(canvas)
      tex.source.wrapMode = 'repeat'
      cache.set(k, tex)
      abonnes.forEach((cb) => cb())
      resolve()
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      resolve()
    }
    img.src = url
  })
  promesses.set(k, p)
  return p
}

// Texture prête (ou undefined) ; déclenche la rasterisation en tâche de fond.
export function texturePixi(
  slug: string | null | undefined,
  couleur: string | null | undefined,
): TexturePixi | undefined {
  if (!slug || !couleur) return undefined
  const t = cache.get(cle(slug, couleur))
  if (!t) void rasteriser(slug, couleur)
  return t
}

// Rasterise (et attend) une liste de couples slug/couleur — utilisé avant de
// générer le rapport, pour que les images contiennent bien les textures.
export function prechargerTextures(
  paires: { slug: string | null | undefined; couleur: string | null | undefined }[],
): Promise<void> {
  const tâches = paires
    .filter((p): p is { slug: string; couleur: string } => !!p.slug && !!p.couleur)
    .map((p) => rasteriser(p.slug, p.couleur))
  return Promise.all(tâches).then(() => undefined)
}

export function surTexturesPretes(cb: () => void): () => void {
  abonnes.add(cb)
  return () => {
    abonnes.delete(cb)
  }
}
