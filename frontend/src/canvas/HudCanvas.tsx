import { useEffect } from 'react'

import { estVisiteur } from '../api/token'
import { BasculeMoteur } from '../carte3d/BasculeMoteur'
import { BasculeCommentaires } from './BasculeCommentaires'
import { BasculeAssocies } from './BasculeAssocies'
import { BasculeAlertes } from './BasculeAlertes'
import { BasculeRessources } from './BasculeRessources'
import { BasculeCadastre } from './BasculeCadastre'
import { BasculeSols } from './BasculeSols'
import { MenuVue } from './MenuVue'
import type { Point2D } from './projection'
import { AvancementCalcul } from '../components/AvancementCalcul'
import { useUIStore } from '../state/uiStore'

// Boutons flottants du canvas : à droite la fiche au survol et le menu « Vue »
// (géométrie conception/terrain, cadrages, animations) ; à gauche l'export image et la
// bascule perspective/plan. Exclus de la capture PNG (classe canvas-outils-vue).
export function HudCanvas({
  plan,
  territoire,
  nbAssocies,
  onAjusterAuTerrain,
  onCentrerSurZoneZero,
  onTelechargerImage,
  onBasculerVuePlan,
}: {
  plan: boolean
  territoire: boolean
  // Éléments d'autres cartes qui touchent celle-ci.
  nbAssocies: number
  onAjusterAuTerrain: () => void
  onCentrerSurZoneZero: () => void
  onTelechargerImage: () => void
  onBasculerVuePlan: () => void
}) {
  const vueGeometrie = useUIStore((s) => s.vueGeometrie)
  const setVueGeometrie = useUIStore((s) => s.setVueGeometrie)
  const panneauxMasques = useUIStore((s) => s.panneauxMasques)
  const ficheSurvol = useUIStore((s) => s.ficheSurvol)
  const basculerFicheSurvol = useUIStore((s) => s.basculerFicheSurvol)
  const survolActif = ficheSurvol || panneauxMasques

  const actionMenu = (fermer: () => void, action: () => void) => () => {
    fermer()
    action()
  }

  return (
    <>
      <div className="canvas-outils-vue canvas-outils-droite">
        <button
          type="button"
          className="canvas-hud-btn"
          onClick={basculerFicheSurvol}
          aria-pressed={survolActif}
          disabled={panneauxMasques}
          title={
            panneauxMasques
              ? 'Fiche au survol : automatique (panneaux masqués)'
              : survolActif
                ? 'Masquer la fiche au survol des éléments'
                : 'Afficher une fiche au survol des éléments'
          }
        >
          ⓘ
        </button>
        <MenuVue>
          {(fermer) => (
            <>
              <div className="menu-actions-vue">
                <span>Géométrie</span>
                <div className="bascule">
                  <button
                    type="button"
                    className={vueGeometrie === 'esquisse' ? 'actif' : ''}
                    onClick={() => setVueGeometrie('esquisse')}
                    title="Géométrie de conception (dessin de l'esquisse)"
                  >
                    Conception
                  </button>
                  <button
                    type="button"
                    className={vueGeometrie === 'terrain' ? 'actif' : ''}
                    onClick={() => setVueGeometrie('terrain')}
                    title="Géométrie relevée / vérifiée sur le terrain"
                  >
                    Terrain
                  </button>
                </div>
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={actionMenu(fermer, onAjusterAuTerrain)}
                title="Dézoomer pour voir tout le terrain"
              >
                ⤢ Ajuster au terrain
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={actionMenu(fermer, onCentrerSurZoneZero)}
                title="Centrer sur la zone la plus proche de 0 (cœur du design)"
              >
                ⊙ Centrer sur la zone 0
              </button>
            </>
          )}
        </MenuVue>
      </div>
      <div className="canvas-outils-vue">
        <BasculeMoteur />
        {!estVisiteur() && (
          <>
            <BasculeRessources />
            <BasculeCommentaires />
            <BasculeAlertes />
          </>
        )}
        <BasculeSols />
        <BasculeCadastre />
        <BasculeAssocies territoire={territoire} nb={nbAssocies} />
        <button
          type="button"
          className="canvas-hud-btn"
          onClick={onTelechargerImage}
          title="Télécharger le canvas en image (PNG)"
        >
          ⤓ Image
        </button>
        <button
          type="button"
          className="canvas-hud-btn"
          onClick={onBasculerVuePlan}
          aria-pressed={plan}
          title={
            plan
              ? 'Revenir à la vue en perspective (isométrique)'
              : 'Vue du dessus (plan vertical, comme un plan classique)'
          }
        >
          {plan ? '⬔ Perspective' : '▦ Plan'}
        </button>
      </div>
    </>
  )
}

// Bandeaux d'état, en bas de la carte (sans chevaucher les boutons du haut) :
// lecture seule (avec sa raison), éphémère — affiché quelques secondes à
// chaque changement de raison —, calcul en cours sur le serveur, et guidage du mode flux (tant qu'il dure).
export function BandeauxCanvas({
  scenarioId,
  peutEditer,
  editable,
  vueTerrain,
  modeFlux,
  fluxSourceId,
}: {
  peutEditer: boolean
  editable: boolean
  vueTerrain: boolean
  modeFlux: boolean
  fluxSourceId: number | null
  scenarioId: number
}) {
  const lecture = peutEditer || estVisiteur()
    ? null
    : !editable
      ? 'Lecture seule — vous n’avez pas la main sur ce scénario'
      : vueTerrain
        ? 'Vue vérifié terrain — repassez en vue « esquisse » pour éditer sur le plan'
        : 'Niveau de zoom éloigné — zoomez pour éditer sur le plan (sauf les zones)'
  return (
    <div className="canvas-bandeaux">
      <AvancementCalcul scenarioId={scenarioId} />
      {modeFlux && (
        <div className="canvas-bandeau flux">
          {fluxSourceId === null
            ? 'Créer un flux : cliquez l’élément source'
            : 'Cliquez l’élément destination'}
        </div>
      )}
      {/* La clé relance l'animation (apparition puis effacement) à chaque
          nouvelle raison. */}
      {lecture && (
        <div key={lecture} className="canvas-bandeau ephemere">
          {lecture}
        </div>
      )}
    </div>
  )
}

// Bulle éphémère au-dessus d'un point du plan : dit l'issue du geste qu'on vient
// de faire (déplacement refusé, suppression de loin…). S'efface d'elle-même.
// `versEcran` : projection de la vue courante, bornée au canvas (ancrageBulle).
export function BulleCanvas({ versEcran }: { versEcran: (monde: Point2D | null) => Point2D }) {
  const bulle = useUIStore((s) => s.bulle)
  const effacerBulle = useUIStore((s) => s.effacerBulle)
  // Rien ne subsiste d'une vue à l'autre (scénario, 2D / 3D).
  useEffect(() => effacerBulle, [effacerBulle])
  if (!bulle) return null
  const { x, y } = versEcran(bulle.monde)
  return (
    <div
      key={bulle.cle}
      className="canvas-bulle"
      role="status"
      style={{ left: x, top: y }}
      onAnimationEnd={effacerBulle}
    >
      {bulle.texte}
    </div>
  )
}
