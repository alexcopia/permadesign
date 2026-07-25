import { useState } from 'react'

import type { Catalogue, PrimitiveGeometrique, TypeCatalogue } from '../api/client'
import { useUIStore } from '../state/uiStore'

const LIBELLES_PRIMITIVES: Record<PrimitiveGeometrique, string> = {
  point: 'Point',
  cercle: 'Cercle',
  ellipse: 'Ellipse',
  polygone: 'Polygone',
  ligne: 'Ligne',
}

function couleurCss(type: TypeCatalogue): string {
  const icone = type.icone as Record<string, unknown>
  return typeof icone?.couleur === 'string' ? icone.couleur : '#8d8577'
}

// Silhouette de chaque primitive géométrique, teintée à la couleur du type.
// Utilisée dans le sous-choix du catalogue (rangée d'icônes, nom en infobulle).
function IconePrimitive({
  primitive,
  couleur,
}: {
  primitive: PrimitiveGeometrique
  couleur: string
}) {
  const trait = { fill: 'none', stroke: couleur, strokeWidth: 1.6, strokeLinejoin: 'round' as const }
  return (
    <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
      {primitive === 'point' && <circle cx="8" cy="8" r="3" fill={couleur} />}
      {primitive === 'cercle' && <circle cx="8" cy="8" r="5.5" {...trait} />}
      {primitive === 'ellipse' && <ellipse cx="8" cy="8" rx="6.5" ry="4" {...trait} />}
      {primitive === 'polygone' && (
        <polygon points="8,2 14,6.5 11.5,13.5 4.5,13.5 2,6.5" {...trait} />
      )}
      {primitive === 'ligne' && (
        <line x1="3" y1="13" x2="13" y2="3" stroke={couleur} strokeWidth="1.8" strokeLinecap="round" />
      )}
    </svg>
  )
}

export function Toolbar({ catalogue, peutEditer }: { catalogue: Catalogue; peutEditer: boolean }) {
  const outilArme = useUIStore((s) => s.outilArme)
  const armerOutil = useUIStore((s) => s.armerOutil)
  const desarmerOutil = useUIStore((s) => s.desarmerOutil)
  const traceEnCours = useUIStore((s) => s.traceEnCours)
  const modeFlux = useUIStore((s) => s.modeFlux)
  const setModeFlux = useUIStore((s) => s.setModeFlux)
  const [recherche, setRecherche] = useState('')
  // Par défaut on n'affiche qu'une catégorie à la fois : le catalogue va grossir,
  // on évite le mur d'éléments à plat. Filtres (recherche) repliés par défaut.
  const [categorie, setCategorie] = useState<string | null>(
    () => catalogue.categories[0]?.slug ?? null,
  )
  const [filtresOuverts, setFiltresOuverts] = useState(false)
  const [choixPrimitivePour, setChoixPrimitivePour] = useState<string | null>(null)

  // Barre d'outils avec recherche textuelle et filtrage par catégorie (spec 12.10).
  // Une recherche active court-circuite la catégorie (recherche transverse).
  const rechercheActive = recherche.trim().length > 0
  const typesVisibles = catalogue.types.filter((type) => {
    if (type.masque_toolbar || type.fixe_toolbar) return false
    if (rechercheActive) return type.libelle.toLowerCase().includes(recherche.toLowerCase())
    if (categorie && !type.categories_menu.includes(categorie)) return false
    return true
  })
  const elementLibre = catalogue.types.find((type) => type.fixe_toolbar)

  const cliquerType = (type: TypeCatalogue) => {
    if (!peutEditer) return
    if (type.primitives.length === 1) {
      armerOutil({ type: type.slug, primitive: type.primitives[0] as PrimitiveGeometrique })
      setChoixPrimitivePour(null)
    } else {
      // Popover contextuel de sous-sélection de primitive (spec 12.10).
      setChoixPrimitivePour(choixPrimitivePour === type.slug ? null : type.slug)
    }
  }

  const rendreEntree = (type: TypeCatalogue) => {
    const actif = outilArme?.type === type.slug
    return (
      <div key={type.slug} className="toolbar-entry">
        <button
          type="button"
          className={`toolbar-btn${actif ? ' actif' : ''}`}
          disabled={!peutEditer}
          onClick={() => cliquerType(type)}
        >
          <span className="swatch" style={{ backgroundColor: couleurCss(type) }} />
          {type.libelle}
        </button>
        {choixPrimitivePour === type.slug && (
          <div className="popover-primitives">
            {type.primitives.map((primitive) => {
              const libelle = LIBELLES_PRIMITIVES[primitive as PrimitiveGeometrique]
              return (
                <button
                  key={primitive}
                  type="button"
                  className="primitive-icone"
                  title={libelle}
                  aria-label={libelle}
                  onClick={() => {
                    armerOutil({ type: type.slug, primitive: primitive as PrimitiveGeometrique })
                    setChoixPrimitivePour(null)
                  }}
                >
                  <IconePrimitive primitive={primitive as PrimitiveGeometrique} couleur={couleurCss(type)} />
                </button>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  const typeArme = outilArme ? catalogue.types.find((t) => t.slug === outilArme.type) : null

  return (
    <aside className="toolbar">
      <div className="toolbar-tete">
        <h2>Catalogue</h2>
        <button
          type="button"
          className={`toolbar-filtre-btn${filtresOuverts ? ' actif' : ''}`}
          onClick={() => setFiltresOuverts((o) => !o)}
          title="Rechercher un type"
          aria-label="Rechercher"
          aria-expanded={filtresOuverts}
        >
          🔍
        </button>
      </div>
      <select
        className="toolbar-cat-select"
        value={rechercheActive ? '' : (categorie ?? '')}
        onChange={(e) => setCategorie(e.target.value || null)}
        disabled={rechercheActive}
        title="Catégorie affichée"
      >
        <option value="">Toutes les catégories</option>
        {catalogue.categories.map((c) => (
          <option key={c.slug} value={c.slug}>
            {c.libelle}
          </option>
        ))}
      </select>
      {filtresOuverts && (
        <input
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder="Rechercher un type…"
          className="toolbar-recherche"
          autoFocus
        />
      )}
      <div className="toolbar-entries">{typesVisibles.map(rendreEntree)}</div>
      {typesVisibles.length === 0 && <p className="placeholder">Aucun type ne correspond.</p>}

      {/* Entrée fixe « élément libre », indépendante de la recherche (spec 12.10). */}
      {elementLibre && (
        <div className="toolbar-fixe">
          <p className="hint">Non catalogué :</p>
          {rendreEntree(elementLibre)}
        </div>
      )}

      {/* Création de flux (clic source puis destination). */}
      <div className="toolbar-flux">
        <button
          type="button"
          className={modeFlux ? 'actif' : ''}
          disabled={!peutEditer}
          onClick={() => setModeFlux(!modeFlux)}
          title="Créer un flux : cliquez la source puis la destination"
        >
          + Flux
        </button>
      </div>

      {outilArme && typeArme && (
        <div className="aide-pose">
          <p>
            <strong>
              {typeArme.libelle} — {LIBELLES_PRIMITIVES[outilArme.primitive]}
            </strong>
          </p>
          {outilArme.primitive === 'point' && <p>Cliquez pour poser.</p>}
          {outilArme.primitive === 'cercle' && <p>Cliquez le centre, puis fixez le rayon.</p>}
          {outilArme.primitive === 'ellipse' && (
            <p>Cliquez le centre, puis fixez le grand rayon et l'orientation.</p>
          )}
          {outilArme.primitive === 'polygone' &&
            (typeArme.pose_rectangulaire ? (
              <p>Cliquez deux coins opposés du rectangle.</p>
            ) : (
              <p>
                Cliquez chaque sommet ({traceEnCours.length} posé
                {traceEnCours.length > 1 ? 's' : ''}). Premier point, Entrée, ou Ctrl+clic (pose le
                dernier point et ferme).
              </p>
            ))}
          {outilArme.primitive === 'ligne' && (
            <p>
              Cliquez chaque point ({traceEnCours.length} posé{traceEnCours.length > 1 ? 's' : ''}).
              Entrée, ou Ctrl+clic pour poser le dernier point et terminer.
            </p>
          )}
          <p>Alt désactive l'accrochage. Échap annule.</p>
          <button type="button" onClick={desarmerOutil}>
            Annuler la pose
          </button>
        </div>
      )}
      {!outilArme && (
        <div className="aide-pose aide-passive">
          <p>Clic : sélectionner. Ctrl+clic ou Ctrl+glisser : sélection multiple.</p>
          <p>Glisser le fond : déplacer la vue. Molette : zoom. Maj+glisser : rotation.</p>
          <p>Double-clic sur une arête : ajouter un sommet. Alt+clic sur un sommet : le supprimer.</p>
        </div>
      )}
    </aside>
  )
}
