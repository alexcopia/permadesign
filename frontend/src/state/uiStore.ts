import { create } from 'zustand'

import type { PrimitiveGeometrique, TypeCatalogue } from '../api/client'
import type { Camera } from '../canvas/projection'

// État local/UI uniquement — l'état serveur reste dans React Query.
export interface OutilArme {
  type: TypeCatalogue
  primitive: PrimitiveGeometrique
}

interface UIState {
  camera: Camera
  setCamera: (camera: Camera) => void
  resetCamera: () => void

  outilArme: OutilArme | null
  armerOutil: (outil: OutilArme) => void
  desarmerOutil: () => void

  // Points déjà posés du tracé en cours (centre du cercle, sommets de polygone/ligne).
  traceEnCours: [number, number][]
  ajouterPointTrace: (point: [number, number]) => void
  viderTrace: () => void

  selectionId: number | null
  setSelection: (id: number | null) => void
}

const CAMERA_INITIALE: Camera = { panX: 420, panY: 160, zoom: 1, rotation: 0 }

export const useUIStore = create<UIState>((set) => ({
  camera: CAMERA_INITIALE,
  setCamera: (camera) => set({ camera }),
  resetCamera: () => set({ camera: CAMERA_INITIALE }),

  outilArme: null,
  armerOutil: (outil) => set({ outilArme: outil, traceEnCours: [], selectionId: null }),
  desarmerOutil: () => set({ outilArme: null, traceEnCours: [] }),

  traceEnCours: [],
  ajouterPointTrace: (point) =>
    set((state) => ({ traceEnCours: [...state.traceEnCours, point] })),
  viderTrace: () => set({ traceEnCours: [] }),

  selectionId: null,
  setSelection: (id) => set({ selectionId: id }),
}))
