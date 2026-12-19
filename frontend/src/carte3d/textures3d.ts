// Textures de la scène 3D dessinées sur canvas.

import { CanvasTexture } from 'three'

// Disque blanc cerclé de sombre (teinté par la couleur du matériau).
export function creerTextureRonde(): CanvasTexture {
  const taille = 64
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = taille
  const ctx = canvas.getContext('2d')!
  ctx.beginPath()
  ctx.arc(taille / 2, taille / 2, taille / 2 - 2, 0, Math.PI * 2)
  ctx.fillStyle = '#3a372f'
  ctx.fill()
  ctx.beginPath()
  ctx.arc(taille / 2, taille / 2, taille / 2 - 9, 0, Math.PI * 2)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  return new CanvasTexture(canvas)
}
