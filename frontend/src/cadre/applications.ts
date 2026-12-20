import type { ComponentType } from 'react'

import { IconeErp, IconePermaDesign, IconePermaGuild } from './IconesApplications'

// Applications de la suite Permacopia, partagées par le lanceur (⊞) et le
// menu latéral. Chaque outil de la suite (ERP, PermaGuild…) reprend ce
// registre et le cadre commun ; `url: null` désigne l'application courante.
// URLs provisoires (prototype) — à câbler sur les vrais services.

export type IdApplication = 'permadesign' | 'permaguild' | 'erp'

export interface Application {
  id: IdApplication
  nom: string
  description: string
  url: string | null
  couleur: string
  Icone: ComponentType
}

export const APPLICATIONS: Application[] = [
  {
    id: 'permadesign',
    nom: 'PermaDesign',
    description: 'Conception permacole du terrain',
    url: null,
    couleur: '#5d8a54',
    Icone: IconePermaDesign,
  },
  {
    id: 'permaguild',
    nom: 'PermaGuild',
    description: 'Catalogue de guildes & compagnonnages',
    url: 'https://permaguild.permacopia.fr',
    couleur: '#7a9a3a',
    Icone: IconePermaGuild,
  },
  {
    id: 'erp',
    nom: 'ERP',
    description: 'Gestion : stocks, cultures, récoltes',
    url: 'https://erp.permacopia.fr',
    couleur: '#a9824f',
    Icone: IconeErp,
  },
]

export function applicationParId(id: IdApplication): Application {
  return APPLICATIONS.find((a) => a.id === id) ?? APPLICATIONS[0]
}
