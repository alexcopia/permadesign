import { useUIStore } from '../state/uiStore'

// Réglage des animations dans les fenêtres de paramètres (même préférence que le
// menu « Vue » de la carte) ; s'applique aussitôt, sans enregistrer la fenêtre.
export function OptionAnimations() {
  const animations = useUIStore((s) => s.animations)
  const setAnimations = useUIStore((s) => s.setAnimations)
  return (
    <label>
      Animations
      <select value={animations ? '1' : '0'} onChange={(e) => setAnimations(e.target.value === '1')}>
        <option value="1">Activées</option>
        <option value="0">Désactivées</option>
      </select>
      <span className="hint">
        Courant de l’eau sur la carte. Désactivées, les triangles restent affichés, immobiles. Réglage propre à ce
        navigateur.
      </span>
    </label>
  )
}
