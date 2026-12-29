// Jeton d'authentification : conservé en localStorage (prototype ; OIDC à
// terme) et lu par le client API à chaque requête.
const CLE = 'permadesign.token'

let jetonMemoire: string | null = localStorage.getItem(CLE)
// Jeton d'un lien de lecture (lienLecture.ts) : remplace la session le temps d'une
// consultation, sans jamais y toucher.
let jetonVisite: string | null = null

export function getToken(): string | null {
  return jetonVisite ?? jetonMemoire
}

export function setVisite(token: string | null): void {
  jetonVisite = token
}

export function estVisiteur(): boolean {
  return jetonVisite !== null
}

export function setToken(token: string | null): void {
  jetonMemoire = token
  if (token) localStorage.setItem(CLE, token)
  else localStorage.removeItem(CLE)
}

// Vrai si un autre onglet a enregistré un jeton plus récent que celui de cet
// onglet (le changement de mot de passe révoque les précédents).
export function jetonRemplace(): boolean {
  const enregistre = localStorage.getItem(CLE)
  return enregistre !== null && enregistre !== jetonMemoire
}

// Règle du serveur (config.LONGUEUR_MIN_MOT_DE_PASSE) pour un nouveau mot de passe.
export const LONGUEUR_MIN_MOT_DE_PASSE = 10
