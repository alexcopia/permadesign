import { useState } from 'react'

// Aide générale : inventaire des commandes (souris et clavier) et rappel des
// bonnes pratiques de conception (méthode Vobredim, zonage fonctionnel,
// analyse fonctionnelle). Ouverte depuis le menu « ⋯ » de l'en-tête.

type Commande = { geste: string; effet: string }
type Rubrique = { titre: string; commandes: Commande[] }

const RUBRIQUES: Rubrique[] = [
  {
    titre: 'Naviguer dans le plan',
    commandes: [
      { geste: 'Glisser le fond', effet: 'Déplacer la vue' },
      { geste: 'Molette', effet: 'Zoom avant / arrière au pointeur' },
      { geste: 'Maj + glisser, ou clic molette + glisser', effet: 'Faire pivoter la vue' },
      { geste: 'Double-clic sur le fond', effet: 'Recentrer la vue sur ce point' },
      { geste: 'Z / Maj+Z', effet: 'Zoom avant / arrière' },
      { geste: 'F', effet: 'Ajuster la vue au terrain entier' },
      { geste: 'Maj+F', effet: 'Cadrer sur l’élément sélectionné' },
      { geste: '0', effet: 'Centrer sur la zone 0 (cœur du design)' },
      { geste: 'Clic sur la boussole', effet: 'Remettre le nord en haut' },
      { geste: '▦ Plan / ⬔ Perspective', effet: 'Basculer vue du dessus ↔ isométrique' },
    ],
  },
  {
    titre: 'Sélectionner',
    commandes: [
      { geste: 'Clic', effet: 'Sélectionner un élément, une zone ou un flux' },
      { geste: 'Ctrl + clic', effet: 'Ajouter ou retirer de la sélection' },
      { geste: 'Ctrl + glisser (fond)', effet: 'Sélection par rectangle' },
      { geste: 'Clic droit', effet: 'Menu contextuel de l’élément ou du fond' },
      { geste: 'Échap', effet: 'Tout désélectionner et désarmer l’outil' },
    ],
  },
  {
    titre: 'Tracer un élément (catalogue)',
    commandes: [
      { geste: 'Point', effet: 'Un clic pour poser' },
      { geste: 'Cercle', effet: 'Clic au centre, puis fixer le rayon' },
      { geste: 'Ellipse', effet: 'Clic au centre, puis grand rayon et orientation' },
      { geste: 'Rectangle', effet: 'Deux coins opposés' },
      { geste: 'Polygone', effet: 'Un clic par sommet ; fermer par le 1ᵉʳ point, Entrée ou Ctrl+clic' },
      { geste: 'Ligne / courbe', effet: 'Un clic par point ; Entrée ou Ctrl+clic pour terminer' },
      { geste: 'Alt (pendant le tracé)', effet: 'Désactiver l’accrochage grille et contours de zones' },
      { geste: 'Échap', effet: 'Annuler la pose en cours' },
    ],
  },
  {
    titre: 'Modifier la géométrie',
    commandes: [
      { geste: 'Glisser un élément', effet: 'Le déplacer (accroché à la grille)' },
      { geste: 'Glisser une poignée', effet: 'Déformer la géométrie' },
      { geste: 'Double-clic sur une arête', effet: 'Insérer un sommet' },
      { geste: 'Alt + clic sur un sommet', effet: 'Supprimer ce sommet' },
      { geste: 'Suppr / Retour arrière', effet: 'Supprimer la sélection (ou le flux sélectionné), à tous les zooms' },
      { geste: 'Clic droit sur un ruisseau', effet: '« Adapter au relief » : recaler le tracé là où le terrain est le plus bas' },
      { geste: 'Clic droit sur une source', effet: '« Créer l’écoulement » : tracer le ruisseau qui en descend' },
      { geste: 'Tuile « Baissière » › Zone', effet: 'Dessiner une zone, même de loin : les baissières s’y tracent en suivant les lignes de niveau' },
      { geste: 'Clic droit sur une zone de baissières', effet: '« Régénérer les baissières » : tout retracer sur le relief actuel' },
    ],
  },
  {
    titre: 'Presse-papier et historique',
    commandes: [
      { geste: 'Ctrl+C', effet: 'Copier la sélection' },
      { geste: 'Ctrl+V', effet: 'Coller (légèrement décalé)' },
      { geste: 'Ctrl+Z', effet: 'Annuler' },
      { geste: 'Ctrl+Y ou Ctrl+Maj+Z', effet: 'Rétablir' },
    ],
  },
  {
    titre: 'Interface',
    commandes: [
      { geste: '☰', effet: 'Masquer les panneaux pour agrandir le canevas' },
      { geste: '📌', effet: 'Épingler le panneau actif (ne rebascule plus sur « Élément »)' },
      { geste: 'Fiche au survol', effet: 'Afficher la fiche d’un élément en le survolant' },
      { geste: 'Vue ▾ › Animations', effet: 'Animer ou figer le courant de l’eau (aussi dans les paramètres)' },
      { geste: '⚠ Alertes', effet: 'Afficher ou masquer les triangles des pentes inversées sur les baissières' },
      { geste: '⤓ Image', effet: 'Télécharger le plan courant en PNG' },
      { geste: '⚠', effet: 'Ouvrir les signalements en attente' },
      { geste: '⋯', effet: 'Nouveau scénario, versions, export vers l’ERP (designers), import, rapport' },
    ],
  },
]

const PRATIQUES: { titre: string; texte: string }[] = [
  {
    titre: 'Concevoir depuis l’ensemble',
    texte:
      'Avant de poser le premier élément, clarifiez la vision, observez le site et repérez ses bordures et ses ressources. Le dessin vient après l’évaluation, pas avant : c’est l’ordre du cycle Vobredim (Vision, Observation, Bordures, Ressources, Évaluation, Design, Implantation, Maintenance).',
  },
  {
    titre: 'Zoner du plus fréquenté au plus sauvage',
    texte:
      'Renseignez la zone permacole de chaque élément (0 à 6) selon la fréquence de passage et l’effort d’entretien : 0 le bâti, 1 le potager visité plusieurs fois par jour, 3 les vergers et le plein champ, 5 le sauvage préservé, 6 les relations extérieures. Les demi-valeurs (3,5 pour un jardin-forêt) affinent les bordures.',
  },
  {
    titre: 'Multifonction et redondance',
    texte:
      'Cherchez à ce que chaque élément porte plusieurs fonctions, et à ce que chaque fonction importante soit portée par plusieurs éléments. C’est cette redondance qui fait la résilience du système.',
  },
  {
    titre: 'Relier les éléments par des flux',
    texte:
      'Tracez d’abord les flux principaux (chemins, eau) lors du zonage, puis les flux secondaires au fil de l’analyse fonctionnelle. Les relations utiles sont de trois ordres : émergence (une fonction naît de la mise en relation), dépendance (la fonction de l’un couvre le besoin de l’autre), compensation (la fonction de l’un compense la contrainte de l’autre).',
  },
  {
    titre: 'Multiplier les bordures',
    texte:
      'Un écotone — la transition entre deux milieux — est plus riche que chacun des milieux qu’il sépare. Préférez les limites sinueuses aux lignes droites et faites se toucher les milieux différents.',
  },
  {
    titre: 'Itérer, et jalonner par des points de contrôle',
    texte:
      'Un design se reprend par cycles successifs, parfois partiels. Enregistrez une version (menu « ⋯ ») avant chaque grande passe : c’est un instantané immuable, consultable, et c’est une version que l’on exporte vers l’ERP.',
  },
  {
    titre: 'À plusieurs, un seul stylo',
    texte:
      'Un seul designer édite à la fois. Cliquez « Éditer » pour prendre la main, « Passer en lecture » pour la rendre dès que vous avez fini. Le propriétaire du scénario peut « Préempter » la main d’un autre : prévenez-le, il repassera en lecture sans perdre son travail déjà enregistré.',
  },
  {
    titre: 'Zoomer pour éditer, dézoomer pour lire',
    texte:
      'L’édition n’est possible que tant que la grille est visible. Trop loin, le plan passe en lecture seule et les éléments se réduisent à des points : c’est la vue de lecture d’ensemble.',
  },
  {
    titre: 'Traiter les signalements',
    texte:
      'Les signalements remontent les incohérences du design (besoin non couvert, contrainte non compensée, incompatibilité de guilde). Videz-les régulièrement plutôt qu’en fin de projet, et confrontez-les aux indicateurs et à la notation permacole du scénario.',
  },
]

export function AideModal({ onFermer }: { onFermer: () => void }) {
  const [onglet, setOnglet] = useState<'commandes' | 'pratiques'>('commandes')

  return (
    <div className="modal-backdrop" onClick={onFermer}>
      <div className="modal modal-aide" onClick={(e) => e.stopPropagation()}>
        <h2>Aide</h2>

        <div className="aide-onglets">
          <button
            type="button"
            className={onglet === 'commandes' ? 'actif' : ''}
            onClick={() => setOnglet('commandes')}
          >
            Commandes
          </button>
          <button
            type="button"
            className={onglet === 'pratiques' ? 'actif' : ''}
            onClick={() => setOnglet('pratiques')}
          >
            Bonnes pratiques
          </button>
        </div>

        {onglet === 'commandes' ? (
          <div className="aide-commandes">
            {RUBRIQUES.map((rubrique) => (
              <section key={rubrique.titre}>
                <h3>{rubrique.titre}</h3>
                <dl>
                  {rubrique.commandes.map((c) => (
                    <div key={c.geste}>
                      <dt>{c.geste}</dt>
                      <dd>{c.effet}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        ) : (
          <div className="aide-pratiques">
            {PRATIQUES.map((p) => (
              <section key={p.titre}>
                <h3>{p.titre}</h3>
                <p>{p.texte}</p>
              </section>
            ))}
          </div>
        )}

        <div className="modal-actions">
          <button type="button" onClick={onFermer}>
            Fermer
          </button>
        </div>
      </div>
    </div>
  )
}
