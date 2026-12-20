// Code court d'un terrain : 3 ou 4 lettres, éventuellement suivies d'un numéro
// de doublon (TLOD, TST2). Même règle que backend/app/schemas/terrain.py.
const MOTIF_CODE = /^[A-Z]{3,4}[0-9]*$/

export function normaliserCodeTerrain(saisie: string): string {
  return saisie.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function codeTerrainValide(code: string): boolean {
  return MOTIF_CODE.test(code)
}
