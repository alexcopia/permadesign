import { useUIStore } from '../state/uiStore'
import { SOURCE_CADASTRE } from '../utils/cadastre'

// Afficher / masquer les parcelles cadastrales et régler leur transparence : plan,
// 3D, limites du terrain et cartes de situation partagent ce réglage.
export function BasculeCadastre() {
  const actif = useUIStore((s) => s.afficherCadastre)
  const basculer = useUIStore((s) => s.basculerCadastre)
  const opacite = useUIStore((s) => s.opaciteCadastre)
  const setOpacite = useUIStore((s) => s.setOpaciteCadastre)
  return (
    <span className="bascule-cadastre">
      <button
        type="button"
        className="canvas-hud-btn"
        onClick={basculer}
        aria-pressed={actif}
        title={`${actif ? 'Masquer' : 'Afficher'} les parcelles cadastrales (France). Tracé indicatif : il ne prouve pas une limite de propriété.`}
      >
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
          <path d="M2 3.5 7 2l7 2.5-1 9L6.500 14 2.500 12z" fill="#f6e5d1" stroke="#8a4b2f" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M7 2 6.500 14M2.200 8l11.300.8" fill="none" stroke="#8a4b2f" strokeWidth="1.1" />
        </svg>{' '}
        Cadastre
      </button>
      {actif && (
        <input
          type="range"
          min={10}
          max={100}
          step={5}
          value={Math.round(opacite * 100)}
          onChange={(e) => setOpacite(Number(e.target.value) / 100)}
          aria-label="Opacité du cadastre"
          title={`Opacité du cadastre : ${Math.round(opacite * 100)} %`}
        />
      )}
    </span>
  )
}

// Source du calque (Licence Ouverte), reprise sur l'image exportée.
export function SourceCadastre() {
  const actif = useUIStore((s) => s.afficherCadastre)
  const etat = useUIStore((s) => s.etatCadastre)
  if (!actif) return null
  return (
    <div className="source-cadastre" role="status">
      {etat === 'indisponible' ? 'Cadastre indisponible pour le moment' : etat === 'chargement' ? 'Cadastre : chargement…' : SOURCE_CADASTRE}
    </div>
  )
}
