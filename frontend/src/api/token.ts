// Jeton d'authentification : conservé en localStorage (prototype ; OIDC à
// terme) et lu par le client API à chaque requête.
const CLE = 'permadesign.token'

let jetonMemoire: string | null = localStorage.getItem(CLE)

export function getToken(): string | null {
  return jetonMemoire
}

export function setToken(token: string | null): void {
  jetonMemoire = token
  if (token) localStorage.setItem(CLE, token)
  else localStorage.removeItem(CLE)
}
