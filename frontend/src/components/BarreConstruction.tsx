import { useEffect, useMemo, useState } from 'react'

import type { Catalogue, PrimitiveGeometrique, TypeCatalogue } from '../api/client'
import { editableDeLoin } from '../canvas/lod'
import { ECHANGES } from '../state/perspectivesTerritoire'
import { useUIStore } from '../state/uiStore'
import { RAISON_SOL, ZONE_SOL } from '../utils/sols'
import { type Echelle, posableA } from '../utils/territoire'
import { IconeCategorie } from './IconeCategorie'
import { VignetteType } from './VignetteType'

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
// Utilisée dans le sous-choix de primitive (rangée d'icônes, nom en infobulle).
function IconePrimitive({ primitive, couleur }: { primitive: PrimitiveGeometrique; couleur: string }) {
  const trait = { fill: 'none', stroke: couleur, strokeWidth: 1.6, strokeLinejoin: 'round' as const }
  return (
    <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
      {primitive === 'point' && <circle cx="8" cy="8" r="3" fill={couleur} />}
      {primitive === 'cercle' && <circle cx="8" cy="8" r="5.5" {...trait} />}
      {primitive === 'ellipse' && <ellipse cx="8" cy="8" rx="6.5" ry="4" {...trait} />}
      {primitive === 'polygone' && <polygon points="8,2 14,6.5 11.5,13.5 4.5,13.5 2,6.5" {...trait} />}
      {primitive === 'ligne' && (
        <line x1="3" y1="13" x2="13" y2="3" stroke={couleur} strokeWidth="1.8" strokeLinecap="round" />
      )}
    </svg>
  )
}

// Façons de poser un type autres que ses primitives : une baissière se dessine,
// ou se trace automatiquement dans une zone (autre type du catalogue).
interface Variante {
  type: string
  primitive: PrimitiveGeometrique
  libelle: string
  description: string
}
const VARIANTES: Record<string, Variante[]> = {
  baissiere: [
    { type: 'baissiere', primitive: 'ligne', libelle: 'À la main', description: 'Dessiner une baissière point par point' },
    {
      type: 'zone_baissieres',
      primitive: 'polygone',
      libelle: 'Zone',
      description: 'Dessiner une zone : les baissières y sont tracées en suivant les lignes de niveau',
    },
  ],
}

const TOUTES = '__toutes__'

// Barre de construction (catalogue, spec 12.10), façon jeu de construction :
// onglets de catégories iconographiés + tuiles des types, en bas de la carte.
// Une recherche active court-circuite la catégorie (recherche transverse).
// Élément libre et création de flux restent toujours accessibles à droite.
export function BarreConstruction({
  catalogue: complet,
  echelle,
  accepte,
  peutEditer,
  zonesSeulement,
  solsModifiables,
  raisonLectureSeule,
}: {
  catalogue: Catalogue
  echelle: Echelle
  // Types de la perspective isolée (territoire) ; null : tous.
  accepte: ((slug: string) => boolean) | null
  peutEditer: boolean
  // De loin : les zones restent disponibles.
  zonesSeulement: boolean
  // Propriétaire du terrain : lui seul en dessine les zones de sol.
  solsModifiables: boolean
  raisonLectureSeule?: string
}) {
  const catalogue = useMemo(
    () => ({ ...complet, types: complet.types.filter((t) => posableA(t, echelle) && (accepte?.(t.slug) ?? true)) }),
    [complet, echelle, accepte],
  )
  const outilArme = useUIStore((s) => s.outilArme)
  const armerOutil = useUIStore((s) => s.armerOutil)
  const desarmerOutil = useUIStore((s) => s.desarmerOutil)
  const traceEnCours = useUIStore((s) => s.traceEnCours)
  const modeFlux = useUIStore((s) => s.modeFlux)
  // Un flux créé dans une perspective isolée qui les masque disparaîtrait aussitôt.
  const avecFlux = useUIStore((s) => s.perspectiveIsolee === null || s.perspectiveIsolee === ECHANGES)
  const setModeFlux = useUIStore((s) => s.setModeFlux)
  const [recherche, setRecherche] = useState('')
  const [choisie, setCategorie] = useState<string>(() => catalogue.categories[0]?.slug ?? TOUTES)
  const [repliee, setRepliee] = useState(false)
  // Sous-choix de primitive : type concerné et ancre écran de la tuile (le
  // popover est en position fixe, hors du conteneur défilant des tuiles).
  const [choixPrimitive, setChoixPrimitive] = useState<{ slug: string; x: number; y: number } | null>(null)

  // Le sous-choix se ferme par Échap, et dès que la construction est impossible.
  useEffect(() => {
    if (!choixPrimitive) return
    const fermer = (e: KeyboardEvent) => e.key === 'Escape' && setChoixPrimitive(null)
    window.addEventListener('keydown', fermer)
    return () => window.removeEventListener('keydown', fermer)
  }, [choixPrimitive])
  const posable = (slug: string) =>
    (slug !== ZONE_SOL || solsModifiables) &&
    (peutEditer || (zonesSeulement && editableDeLoin(catalogue.types.find((t) => t.slug === slug))))
  const construisible = (slug: string) => posable(slug) || Boolean(VARIANTES[slug]?.some((v) => posable(v.type)))
  const sousChoix = choixPrimitive && construisible(choixPrimitive.slug) ? choixPrimitive : null

  // Perspective isolée : ses quelques types d'un coup. Onglet absent de cette carte : tout.
  const categorie =
    accepte || !catalogue.types.some((t) => !t.masque_toolbar && t.categories_menu.includes(choisie)) ? TOUTES : choisie

  const rechercheActive = recherche.trim().length > 0
  const typesVisibles = catalogue.types.filter((type) => {
    if (type.masque_toolbar || type.fixe_toolbar) return false
    if (rechercheActive) return type.libelle.toLowerCase().includes(recherche.toLowerCase())
    if (categorie !== TOUTES && !type.categories_menu.includes(categorie)) return false
    return true
  })
  const elementLibre = catalogue.types.find((type) => type.fixe_toolbar)
  // Nombre de types par catégorie (pastille des onglets).
  const compte = (slug: string) =>
    catalogue.types.filter((t) => !t.masque_toolbar && !t.fixe_toolbar && t.categories_menu.includes(slug))
      .length
  const categoriesNonVides = catalogue.categories.filter((c) => compte(c.slug) > 0)

  const cliquerType = (type: TypeCatalogue, ancre: HTMLElement) => {
    if (!construisible(type.slug)) return
    if (type.primitives.length === 1 && !VARIANTES[type.slug]) {
      armerOutil({ type: type.slug, primitive: type.primitives[0] as PrimitiveGeometrique })
      setChoixPrimitive(null)
    } else {
      // Sous-choix contextuel de primitive (spec 12.10).
      const r = ancre.getBoundingClientRect()
      setChoixPrimitive(
        choixPrimitive?.slug === type.slug
          ? null
          : // Libellés des variantes : plus larges que la tuile, à garder dans la fenêtre.
            { slug: type.slug, x: Math.max(r.left + r.width / 2, VARIANTES[type.slug] ? 110 : 0), y: r.top },
      )
    }
  }

  const rendreTuile = (type: TypeCatalogue, libre = false) => {
    const variantes = VARIANTES[type.slug]
    const actif = outilArme != null && (outilArme.type === type.slug || variantes?.some((v) => v.type === outilArme.type))
    const nbChoix = variantes?.length ?? type.primitives.length
    return (
      <div key={type.slug} className="tuile-construction-boite">
        <button
          type="button"
          className={`tuile-construction${actif ? ' actif' : ''}${libre ? ' libre' : ''}`}
          disabled={!construisible(type.slug)}
          onClick={(e) => cliquerType(type, e.currentTarget)}
          title={construisible(type.slug) ? `Construire : ${type.libelle}` : ((type.slug === ZONE_SOL && !solsModifiables ? RAISON_SOL : raisonLectureSeule) ?? type.libelle)}
        >
          <VignetteType type={type} />
          <span className="tuile-libelle">{type.libelle}</span>
          {nbChoix > 1 && (
            <span className="tuile-variantes" aria-hidden="true">
              {nbChoix}
            </span>
          )}
        </button>
        {sousChoix?.slug === type.slug && (
          <div className="popover-primitives" style={{ left: sousChoix.x, top: sousChoix.y }}>
            {variantes?.map((v) => (
              <button
                key={v.type}
                type="button"
                className="primitive-icone variante-pose"
                disabled={!posable(v.type)}
                title={posable(v.type) ? v.description : raisonLectureSeule}
                onClick={() => {
                  armerOutil({ type: v.type, primitive: v.primitive })
                  setChoixPrimitive(null)
                }}
              >
                <IconePrimitive primitive={v.primitive} couleur={couleurCss(type)} /> {v.libelle}
              </button>
            ))}
            {!variantes && type.primitives.map((primitive) => {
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
                    setChoixPrimitive(null)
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
    <section
      className={`barre-construction${repliee ? ' repliee' : ''}`}
      aria-label="Catalogue de construction"
    >
      {/* Consigne de pose de l'outil armé, en carte au-dessus de la barre. */}
      {outilArme && typeArme && (
        <div className="aide-pose carte-consigne">
          <div className="carte-consigne-tete">
            <VignetteType type={typeArme} taille={40} />
            <strong>
              {typeArme.libelle} — {LIBELLES_PRIMITIVES[outilArme.primitive]}
            </strong>
          </div>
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
                {traceEnCours.length > 1 ? 's' : ''}). Premier point, Entrée, ou Ctrl+clic (pose le dernier
                point et ferme).
              </p>
            ))}
          {outilArme.type === 'zone_baissieres' && (
            <p>Les baissières y seront tracées en suivant les lignes de niveau, reliées par leurs trop-pleins.</p>
          )}
          {outilArme.primitive === 'ligne' && (
            <p>
              Cliquez chaque point ({traceEnCours.length} posé{traceEnCours.length > 1 ? 's' : ''}). Entrée,
              ou Ctrl+clic pour poser le dernier point et terminer.
            </p>
          )}
          <p className="hint">Alt désactive l'accrochage. Échap annule.</p>
          <button type="button" onClick={desarmerOutil}>
            Annuler la pose
          </button>
        </div>
      )}

      {sousChoix && <div className="menu-profil-fond" onClick={() => setChoixPrimitive(null)} />}
      <div className="barre-construction-onglets" role="tablist">
        <button
          type="button"
          className="barre-construction-replier"
          onClick={() => setRepliee((r) => !r)}
          aria-expanded={!repliee}
          title={repliee ? 'Déplier le catalogue' : 'Replier le catalogue'}
        >
          {repliee ? '▴' : '▾'}
        </button>
        <span className="barre-construction-titre">Construire</span>
        {categoriesNonVides.map((c) => (
          <button
            key={c.slug}
            type="button"
            role="tab"
            aria-selected={!rechercheActive && categorie === c.slug}
            className={`onglet-categorie${!rechercheActive && categorie === c.slug ? ' actif' : ''}`}
            onClick={() => {
              setCategorie(c.slug)
              setRecherche('')
              setRepliee(false)
            }}
            title={c.libelle}
          >
            <IconeCategorie slug={c.slug} />
            <span>{c.libelle}</span>
          </button>
        ))}
        <button
          type="button"
          role="tab"
          aria-selected={!rechercheActive && categorie === TOUTES}
          className={`onglet-categorie${!rechercheActive && categorie === TOUTES ? ' actif' : ''}`}
          onClick={() => {
            setCategorie(TOUTES)
            setRecherche('')
            setRepliee(false)
          }}
          title="Toutes les catégories"
        >
          <IconeCategorie slug="toutes" />
          <span>Tout</span>
        </button>
        <span className="flexible" />
        <input
          className="barre-construction-recherche"
          value={recherche}
          onChange={(e) => {
            setRecherche(e.target.value)
            setRepliee(false)
          }}
          placeholder="Rechercher un type…"
          aria-label="Rechercher un type"
        />
      </div>

      {!repliee && (
        <div className="barre-construction-corps">
          <div className="barre-construction-tuiles">
            {typesVisibles.map((t) => rendreTuile(t))}
            {typesVisibles.length === 0 && <p className="placeholder">Aucun type ne correspond.</p>}
          </div>
          {/* Entrées fixes : élément libre (non catalogué) et création de flux. */}
          <div className="barre-construction-fixes">
            {elementLibre && rendreTuile(elementLibre, true)}
            {avecFlux && (
            <div className="tuile-construction-boite">
              <button
                type="button"
                className={`tuile-construction outil-flux${modeFlux ? ' actif' : ''}`}
                disabled={!peutEditer}
                onClick={() => setModeFlux(!modeFlux)}
                title="Créer un flux : cliquez la source puis la destination"
              >
                <svg viewBox="0 0 64 52" width="56" height="45.5" aria-hidden="true">
                  <circle cx="14" cy="30" r="7" fill="#d9e6cb" stroke="#5d8a54" strokeWidth="1.5" />
                  <circle cx="50" cy="22" r="7" fill="#d9e6cb" stroke="#5d8a54" strokeWidth="1.5" />
                  <path
                    d="M21 28c8-4 14-5 20-5"
                    fill="none"
                    stroke="#55677a"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  <path d="m37 18.5 5.5 4.5-6 3.5" fill="none" stroke="#55677a" strokeWidth="2.2" />
                </svg>
                <span className="tuile-libelle">Flux</span>
              </button>
            </div>
            )}
          </div>
        </div>
      )}
      {!peutEditer && raisonLectureSeule && !repliee && (
        <p className="barre-construction-raison">{raisonLectureSeule}</p>
      )}
    </section>
  )
}
