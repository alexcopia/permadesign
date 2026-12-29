// Lien de lecture confié à l'ERP à l'export : `/scenarios/1/versions/2#acces=<jeton>`.
// Il ouvre cette version à un client, sans compte. Le jeton quitte aussitôt la barre
// d'adresse ; il ne vaut que dans cet onglet, pour qu'un rechargement marche encore.
const CLE = 'permadesign.lien'
const PREFIXE = '#acces='

type Stockage = Pick<Storage, 'getItem' | 'setItem'>

export function recueillirLien(
  { pathname, search, hash }: Pick<Location, 'pathname' | 'search' | 'hash'>,
  stockage: Stockage,
  remplacer: (url: string) => void,
): void {
  if (!hash.startsWith(PREFIXE)) return
  stockage.setItem(CLE, JSON.stringify({ chemin: pathname, jeton: hash.slice(PREFIXE.length) }))
  remplacer(pathname + search)
}

// Le jeton recueilli pour cette page ; celui d'une autre version ne sert pas ici.
export function jetonDuLien(chemin: string, stockage: Stockage): string | null {
  try {
    const lien = JSON.parse(stockage.getItem(CLE) ?? 'null') as { chemin: string; jeton: string } | null
    return lien?.chemin === chemin ? lien.jeton : null
  } catch {
    return null
  }
}
