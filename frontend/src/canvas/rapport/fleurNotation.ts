// Fleur d'ombelles de la notation permacole, rendue en PNG pour le rapport
// (réplique du diagramme radial du panneau Notation de l'application).

import type { Notation } from '../../api/client'

const OMBELLES: { cle: string; libelle: string }[] = [
  { cle: 'biosource', libelle: 'Biosourcé' },
  { cle: 'climat', libelle: 'Climat' },
  { cle: 'localite', libelle: 'Localité' },
  { cle: 'biodiversite', libelle: 'Biodiversité' },
  { cle: 'sante_environnementale', libelle: 'Santé env.' },
  { cle: 'autosuffisance_alimentaire', libelle: 'Autosuff. alim.' },
  { cle: 'autonomie_energetique', libelle: 'Auton. énergie' },
  { cle: 'autonomie_eau', libelle: 'Auton. eau' },
  { cle: 'autonomie_technologique', libelle: 'Auton. techno.' },
  { cle: 'social', libelle: 'Social' },
  { cle: 'competences', libelle: 'Compétences' },
  { cle: 'permacircularite', libelle: 'Permacirc.' },
]

const VALEUR_NOTE: Record<string, number> = { A: 7, B: 6, C: 5, D: 4, E: 3, F: 2, G: 1 }

function couleurNote(note: string): string {
  const v = VALEUR_NOTE[note] ?? 4
  const clarte = 85 - (v - 1) * 9
  return `hsl(110, 30%, ${clarte}%)`
}

function svgFleur(notation: Notation): string {
  const centre = 150
  const notes = notation.notes as Record<string, { note?: string }>
  let corps = ''
  OMBELLES.forEach((o, i) => {
    const note = notes[o.cle]?.note ?? 'G'
    const valeur = VALEUR_NOTE[note] ?? 1
    const angle = ((i * 30 - 90) * Math.PI) / 180
    const longueur = 28 + valeur * 13
    const bx = centre + Math.cos(angle) * longueur
    const by = centre + Math.sin(angle) * longueur
    const lx = centre + Math.cos(angle) * 128
    const ly = centre + Math.sin(angle) * 128
    const ecx = centre + Math.cos(angle) * (longueur / 2)
    const ecy = centre + Math.sin(angle) * (longueur / 2)
    corps +=
      `<ellipse cx="${ecx}" cy="${ecy}" rx="${longueur / 2}" ry="10" ` +
      `transform="rotate(${i * 30 - 90} ${ecx} ${ecy})" fill="${couleurNote(note)}" ` +
      `stroke="hsl(110, 30%, 25%)" stroke-width="0.6"/>` +
      `<text x="${bx}" y="${by}" text-anchor="middle" dominant-baseline="middle" ` +
      `font-family="sans-serif" font-size="12" font-weight="700" fill="#1e2a1a">${note}</text>` +
      `<text x="${lx}" y="${ly}" text-anchor="middle" dominant-baseline="middle" ` +
      `font-family="sans-serif" font-size="9" fill="#3a372f">${o.libelle}</text>`
  })
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300" width="300" height="300">` +
    `<rect width="300" height="300" fill="#f6f3ec"/>${corps}` +
    `<circle cx="150" cy="150" r="14" fill="hsl(110, 30%, 30%)"/></svg>`
  )
}

// Rasterise la fleur en data URL PNG.
export async function rendreFleurNotation(notation: Notation): Promise<string> {
  const svg = svgFleur(notation)
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('Rendu de la fleur de notation impossible'))
      img.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = 300
    canvas.height = 300
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0, 300, 300)
    return canvas.toDataURL('image/png')
  } finally {
    URL.revokeObjectURL(url)
  }
}
