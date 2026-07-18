import type { PrimitiveGeometrique, TypeCatalogue } from '../api/client'

// Icônes référencées par identifiant de type : formes plates en aplat,
// remplaçables sans toucher aux composants de rendu.
// Palette : verts et neutres naturels, pas de paire rouge/vert (accessibilité daltonisme).
export interface IconeType {
  libelle: string
  couleur: number
  couleurContour: number
  pointille: boolean
  primitives: PrimitiveGeometrique[]
  // Pose du polygone en 2 clics (coins opposés d'un rectangle) au lieu du
  // tracé libre sommet par sommet — ex. empreinte de bâtiment.
  poseRectangulaire?: boolean
}

export const ICONES: Record<TypeCatalogue, IconeType> = {
  guilde: {
    libelle: 'Guilde',
    couleur: 0x5d8a54,
    couleurContour: 0x3c5c36,
    pointille: false,
    primitives: ['point', 'cercle', 'polygone'],
  },
  mare: {
    libelle: 'Mare',
    couleur: 0x6e94a8,
    couleurContour: 0x4a6b7d,
    pointille: false,
    primitives: ['cercle', 'ellipse', 'polygone'],
  },
  poulailler: {
    libelle: 'Poulailler',
    couleur: 0x8a6a4c,
    couleurContour: 0x5f4832,
    pointille: false,
    primitives: ['polygone'],
    poseRectangulaire: true,
  },
  chemin: {
    libelle: 'Chemin',
    couleur: 0x8f8779,
    couleurContour: 0x6b6457,
    pointille: true,
    primitives: ['ligne'],
  },
}

export const COULEUR_SELECTION = 0xc07b3a
export const COULEUR_FOND = 0xf6f3ec
export const COULEUR_SOL = 0xece5d3
export const COULEUR_GRILLE = 0xd9d2c0
