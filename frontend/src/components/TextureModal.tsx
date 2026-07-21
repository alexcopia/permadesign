import { useState } from 'react'

import { CATEGORIES_TEXTURE, svgTexture, texturesParCategorie } from '../canvas/textures/textures'

// Fenêtre de choix d'une texture : onglets par catégorie + grille d'aperçus
// (le motif est affiché dans la couleur courante de l'élément).
export function TextureModal({
  titre,
  valeur,
  couleurApercu,
  onChoisir,
  onFermer,
}: {
  titre: string
  valeur: string | null
  couleurApercu: string
  onChoisir: (slug: string | null) => void
  onFermer: () => void
}) {
  const parCategorie = texturesParCategorie()
  const [categorie, setCategorie] = useState(CATEGORIES_TEXTURE[0].slug)
  const textures = parCategorie.get(categorie) ?? []

  const choisir = (slug: string | null) => {
    onChoisir(slug)
    onFermer()
  }

  return (
    <div className="modal-backdrop" onClick={onFermer}>
      <div className="modal texture-modal" onClick={(e) => e.stopPropagation()}>
        <h2>{titre}</h2>
        <div className="texture-categories">
          {CATEGORIES_TEXTURE.map((c) => (
            <button
              key={c.slug}
              type="button"
              className={c.slug === categorie ? 'actif' : ''}
              onClick={() => setCategorie(c.slug)}
            >
              {c.libelle}
            </button>
          ))}
        </div>
        <div className="texture-grille">
          <button
            type="button"
            className={`texture-vignette${valeur == null ? ' actif' : ''}`}
            onClick={() => choisir(null)}
          >
            <span className="texture-aucune">∅</span>
            <span className="texture-nom">Aucune</span>
          </button>
          {textures.map((t) => (
            <button
              key={t.slug}
              type="button"
              className={`texture-vignette${valeur === t.slug ? ' actif' : ''}`}
              title={t.nom}
              onClick={() => choisir(t.slug)}
            >
              <span
                className="texture-apercu"
                // eslint-disable-next-line react/no-danger
                dangerouslySetInnerHTML={{ __html: svgTexture(t, couleurApercu, 72) }}
              />
              <span className="texture-nom">{t.nom}</span>
            </button>
          ))}
        </div>
        <div className="modal-actions">
          <button type="button" onClick={onFermer}>
            Fermer
          </button>
        </div>
      </div>
    </div>
  )
}
