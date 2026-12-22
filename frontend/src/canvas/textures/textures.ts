// Catalogue de textures vectorielles pour les formes surfaciques.
//
// Chaque texture est une TUILE SVG monochrome (viewBox 0 0 100 100) répétée sur
// la forme puis TEINTÉE à la couleur voulue. Les formes internes ne fixent pas
// de couleur : elles héritent du groupe englobant. Les `fill-opacity` /
// `stroke-opacity` donnent des nuances d'une même teinte.
//
// RACCORD : `svgTexture` rend la tuile en 3×3 exemplaires décalés de ±100 et ne
// conserve que le carré central ; tout motif qui déborde d'un bord est complété
// par la copie du bord opposé → jointures sans couture. Il suffit donc de placer
// UNE période de motif dans [0,100] (les débordements sont gérés).
//
// `echelleMonde` = côté de la tuile en unités monde (cellules) : règle la
// densité du motif.

export interface Texture {
  slug: string
  nom: string
  categorie: string
  echelleMonde: number
  svg: string // contenu interne (sans <svg>) ; couleur héritée du parent
}

export const CATEGORIES_TEXTURE: { slug: string; libelle: string }[] = [
  { slug: 'arbre', libelle: 'Arbre' },
  { slug: 'potager', libelle: 'Potager' },
  { slug: 'fruits', libelle: 'Fruits' },
  { slug: 'haie', libelle: 'Haie' },
  { slug: 'chemin', libelle: 'Chemin' },
  { slug: 'eau', libelle: 'Eau' },
]

// --- Helpers de génération (motifs paramétriques) -------------------------
// Un « atlas » d'arbres/plantes vus de dessus, chacun en variante GROUPE
// (canopée dense, motifs qui débordent → raccord) et SEUL (un sujet centré,
// grande échelle → sujets espacés).

const r1 = (v: number) => Math.round(v * 10) / 10
const rot = (deg: number, cx: number, cy: number) => `rotate(${r1(deg)} ${r1(cx)} ${r1(cy)})`

// Rond festonné : cœur + anneaux + bord en lobes (symbole de paysagiste).
function couronne(cx: number, cy: number, r: number, n = 11): string {
  let s = ''
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const rr = r * (0.68 + 0.08 * Math.sin(i * 2.3))
    s += `<circle cx="${r1(cx + Math.cos(a) * rr)}" cy="${r1(cy + Math.sin(a) * rr)}" r="${r1(r * 0.34)}" fill-opacity="0.7"/>`
  }
  s += `<circle cx="${cx}" cy="${cy}" r="${r1(r * 0.64)}" fill-opacity="0.95"/>`
  s += `<circle cx="${cx}" cy="${cy}" r="${r1(r * 0.4)}" fill-opacity="0.5"/>`
  s += `<circle cx="${cx}" cy="${cy}" r="${r1(r * 0.16)}" fill-opacity="0.85"/>`
  return s
}

// Cercles concentriques (arbre « cible » des plans de paysage).
function cercles(cx: number, cy: number, r: number): string {
  return (
    `<circle cx="${cx}" cy="${cy}" r="${r1(r)}" fill-opacity="0.3"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r1(r * 0.72)}" fill-opacity="0.48"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r1(r * 0.46)}" fill-opacity="0.7"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r1(r * 0.2)}" fill-opacity="0.95"/>`
  )
}

// Couronne organique : contour irrégulier (arbre « touffu »).
function organique(cx: number, cy: number, r: number, graine = 0, n = 18): string {
  let d = ''
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2
    const rr = r * (0.6 + 0.36 * Math.abs(Math.sin(i * 1.6 + graine)))
    const x = r1(cx + Math.cos(a) * rr)
    const y = r1(cy + Math.sin(a) * rr)
    d += (i === 0 ? 'M' : 'L') + x + ' ' + y + ' '
  }
  return `<path d="${d}Z" fill-opacity="0.9"/><circle cx="${cx}" cy="${cy}" r="${r1(r * 0.28)}" fill-opacity="0.5"/>`
}

// Conifère : un triangle.
function conifere(cx: number, base: number, largeur: number, hauteur: number): string {
  const demi = largeur / 2
  return `<path d="M${cx} ${r1(base - hauteur)} L${r1(cx + demi)} ${base} L${r1(cx - demi)} ${base} Z" fill-opacity="0.9"/>`
}

// Palmier : frondes rayonnantes (fines ellipses) + cœur.
function palmier(cx: number, cy: number, r: number, n = 8): string {
  let s = ''
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const mx = cx + Math.cos(a) * r * 0.5
    const my = cy + Math.sin(a) * r * 0.5
    s += `<ellipse cx="${r1(mx)}" cy="${r1(my)}" rx="${r1(r * 0.5)}" ry="${r1(r * 0.12)}" transform="${rot((a * 180) / Math.PI, mx, my)}" fill-opacity="0.8"/>`
  }
  return s + `<circle cx="${cx}" cy="${cy}" r="${r1(r * 0.14)}"/>`
}

// Buisson / plante : rosette de feuilles vue de dessus.
function buisson(cx: number, cy: number, r: number, n = 7): string {
  let s = ''
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const mx = cx + Math.cos(a) * r * 0.5
    const my = cy + Math.sin(a) * r * 0.5
    s += `<ellipse cx="${r1(mx)}" cy="${r1(my)}" rx="${r1(r * 0.48)}" ry="${r1(r * 0.24)}" transform="${rot((a * 180) / Math.PI, mx, my)}" fill-opacity="0.82"/>`
  }
  return s + `<circle cx="${cx}" cy="${cy}" r="${r1(r * 0.22)}" fill-opacity="0.55"/>`
}

// Bosquet : applique un motif (cx,cy,r[,graine]) à un semis de positions qui
// débordent des bords (raccord assuré par le rendu 3×3).
const POS_BOSQUET: [number, number, number][] = [
  [30, 32, 1],
  [70, 27, 0.82],
  [76, 66, 0.95],
  [32, 71, 0.84],
  [54, 52, 0.66],
]
function bosquet(motif: (cx: number, cy: number, r: number, g: number) => string, base = 22): string {
  return POS_BOSQUET.map(([x, y, sc], i) => motif(x, y, base * sc, i * 1.7)).join('')
}

function pointsDisperses(
  liste: [number, number, number][],
  opacite = 1,
  stem = false,
): string {
  return liste
    .map(([x, y, r]) => {
      const tige = stem ? `<rect x="${r1(x - 0.5)}" y="${r1(y - r - 3)}" width="1.4" height="3.2"/>` : ''
      return `${tige}<circle cx="${x}" cy="${y}" r="${r}" fill-opacity="${opacite}"/>`
    })
    .join('')
}

// Appareil de pavés/briques (running bond), périodique sur la hauteur.
function paves(): string {
  const h = 25
  const bw = 50
  let s = ''
  for (let row = 0; row < 4; row++) {
    const y = row * h
    const off = (row % 2) * (bw / 2)
    for (let x = off - bw; x < 100; x += bw) {
      s += `<rect x="${r1(x + 2)}" y="${y + 2}" width="${bw - 4}" height="${h - 4}" rx="4" fill-opacity="0.82"/>`
    }
  }
  return s
}

// --- Catalogue ------------------------------------------------------------

export const TEXTURES: Texture[] = [
  // --- Arbre (atlas : chaque forme en GROUPE et en SEUL) -----------------
  // Rond festonné
  {
    slug: 'arbre-rond-groupe',
    nom: 'Rond (bosquet)',
    categorie: 'arbre',
    echelleMonde: 3.2,
    svg: bosquet((x, y, r) => couronne(x, y, r), 22),
  },
  {
    slug: 'arbre-rond-seul',
    nom: 'Rond',
    categorie: 'arbre',
    echelleMonde: 5,
    svg: couronne(50, 50, 32, 13),
  },
  // Cercles concentriques
  {
    slug: 'arbre-cercles-groupe',
    nom: 'Cercles (bosquet)',
    categorie: 'arbre',
    echelleMonde: 3.4,
    svg: bosquet((x, y, r) => cercles(x, y, r), 20),
  },
  {
    slug: 'arbre-cercles-seul',
    nom: 'Cercles',
    categorie: 'arbre',
    echelleMonde: 5,
    svg: cercles(50, 50, 33),
  },
  // Couronne organique
  {
    slug: 'arbre-organique-groupe',
    nom: 'Organique (bosquet)',
    categorie: 'arbre',
    echelleMonde: 3.2,
    svg: bosquet((x, y, r, g) => organique(x, y, r, g), 22),
  },
  {
    slug: 'arbre-organique-seul',
    nom: 'Organique',
    categorie: 'arbre',
    echelleMonde: 5,
    svg: organique(50, 50, 32, 1),
  },
  // Conifère
  {
    slug: 'arbre-conifere-groupe',
    nom: 'Conifère (bosquet)',
    categorie: 'arbre',
    echelleMonde: 2.8,
    svg:
      conifere(26, 60, 26, 46) +
      conifere(62, 52, 30, 52) +
      conifere(84, 84, 24, 42) +
      conifere(44, 92, 26, 46) +
      conifere(12, 96, 22, 38),
  },
  {
    slug: 'arbre-conifere-seul',
    nom: 'Conifère',
    categorie: 'arbre',
    echelleMonde: 4,
    svg: conifere(50, 84, 44, 74),
  },
  // Palmier
  {
    slug: 'arbre-palmier-groupe',
    nom: 'Palmier (bosquet)',
    categorie: 'arbre',
    echelleMonde: 3,
    svg: bosquet((x, y, r) => palmier(x, y, r), 20),
  },
  {
    slug: 'arbre-palmier-seul',
    nom: 'Palmier',
    categorie: 'arbre',
    echelleMonde: 4.5,
    svg: palmier(50, 50, 32, 9),
  },
  // Buisson / plante
  {
    slug: 'arbre-buisson-groupe',
    nom: 'Buisson (massif)',
    categorie: 'arbre',
    echelleMonde: 2.4,
    svg: bosquet((x, y, r) => buisson(x, y, r), 18),
  },
  {
    slug: 'arbre-buisson-seul',
    nom: 'Buisson',
    categorie: 'arbre',
    echelleMonde: 3.4,
    svg: buisson(50, 50, 30, 8),
  },
  // --- Potager -----------------------------------------------------------
  {
    slug: 'potager-rangs',
    nom: 'Rangs',
    categorie: 'potager',
    echelleMonde: 2,
    svg: [16, 50, 84]
      .map((y) =>
        [10, 30, 50, 70, 90]
          .map((x) => `<ellipse cx="${x}" cy="${y}" rx="6" ry="9" fill-opacity="0.9"/>`)
          .join(''),
      )
      .join(''),
  },
  {
    slug: 'potager-buttes',
    nom: 'Buttes',
    categorie: 'potager',
    echelleMonde: 2.4,
    svg:
      `<rect x="-6" y="16" width="112" height="16" rx="8" fill-opacity="0.5"/>` +
      `<rect x="-6" y="60" width="112" height="16" rx="8" fill-opacity="0.5"/>` +
      [12, 32, 52, 72, 92]
        .map((x) => `<circle cx="${x}" cy="24" r="4"/><circle cx="${x}" cy="68" r="4"/>`)
        .join(''),
  },
  // --- Fruits (densités/tailles variées ; typiquement en secondaire) ------
  {
    slug: 'fruits-baies',
    nom: 'Baies',
    categorie: 'fruits',
    echelleMonde: 1.8,
    svg: pointsDisperses(
      [
        [14, 16, 2.2],
        [36, 10, 2],
        [58, 18, 2.3],
        [80, 12, 2],
        [24, 34, 2.1],
        [48, 40, 2.3],
        [72, 36, 2],
        [92, 30, 2.2],
        [12, 58, 2],
        [34, 64, 2.3],
        [56, 60, 2.1],
        [78, 66, 2.2],
        [20, 84, 2],
        [46, 88, 2.3],
        [68, 82, 2.1],
        [90, 88, 2.2],
      ],
      0.95,
    ),
  },
  {
    slug: 'fruits-petits',
    nom: 'Petits fruits',
    categorie: 'fruits',
    echelleMonde: 2.4,
    svg: pointsDisperses(
      [
        [22, 24, 4],
        [58, 16, 3.6],
        [84, 34, 4],
        [38, 50, 3.8],
        [68, 58, 4],
        [16, 72, 3.6],
        [90, 82, 4],
        [46, 86, 3.8],
      ],
      0.95,
      true,
    ),
  },
  {
    slug: 'fruits-gros',
    nom: 'Gros fruits',
    categorie: 'fruits',
    echelleMonde: 3.4,
    svg: pointsDisperses(
      [
        [28, 30, 8],
        [72, 40, 8.5],
        [40, 74, 8],
        [84, 82, 7.5],
      ],
      0.95,
      true,
    ),
  },
  {
    slug: 'fruits-pommes',
    nom: 'Pommes',
    categorie: 'fruits',
    echelleMonde: 3,
    svg: pointsDisperses(
      [
        [29, 33, 7],
        [69, 59, 7],
        [47, 82, 6.5],
        [86, 20, 6],
      ],
      0.95,
      true,
    ),
  },
  // --- Haie --------------------------------------------------------------
  {
    slug: 'haie-dense',
    nom: 'Haie dense',
    categorie: 'haie',
    echelleMonde: 1.6,
    svg: [14, 38, 62, 86]
      .map((y, r) =>
        [8, 26, 44, 62, 80, 98]
          .map(
            (x, c) =>
              `<circle cx="${x - (r % 2) * 9}" cy="${y}" r="9" fill-opacity="${0.6 + ((c + r) % 3) * 0.13}"/>`,
          )
          .join(''),
      )
      .join(''),
  },
  // --- Chemin ------------------------------------------------------------
  {
    slug: 'chemin-gravier',
    nom: 'Gravier',
    categorie: 'chemin',
    echelleMonde: 1.4,
    svg: pointsDisperses(
      [
        [16, 18, 3.4],
        [40, 12, 2.4],
        [66, 20, 3.8],
        [88, 14, 2.6],
        [26, 40, 2.8],
        [52, 44, 3.6],
        [80, 42, 2.4],
        [12, 64, 3.2],
        [44, 70, 2.6],
        [70, 66, 3.6],
        [92, 72, 2.8],
        [30, 90, 3],
        [60, 90, 2.6],
        [84, 92, 3.2],
      ],
      0.75,
    ),
  },
  {
    slug: 'chemin-paves',
    nom: 'Pavés',
    categorie: 'chemin',
    echelleMonde: 1.8,
    svg: paves(),
  },
  // --- Eau ---------------------------------------------------------------
  {
    slug: 'eau-vaguelettes',
    nom: 'Vaguelettes',
    categorie: 'eau',
    echelleMonde: 2.6,
    // Vagues réparties à période 100/3 (raccord vertical) ; fill="none".
    svg: `
      <g fill="none" stroke-width="3.5" stroke-linecap="round">
        <path d="M0 17 Q25 5 50 17 T100 17" stroke-opacity="0.85"/>
        <path d="M0 50 Q25 38 50 50 T100 50" stroke-opacity="0.7"/>
        <path d="M0 83 Q25 71 50 83 T100 83" stroke-opacity="0.9"/>
      </g>`,
  },
]

const COULEUR_REPLI = '#888888'

const _parSlug = new Map(TEXTURES.map((t) => [t.slug, t]))

export function texture(slug: string | null | undefined): Texture | undefined {
  return slug ? _parSlug.get(slug) : undefined
}

export function texturesParCategorie(): Map<string, Texture[]> {
  const map = new Map<string, Texture[]>()
  for (const c of CATEGORIES_TEXTURE) map.set(c.slug, [])
  for (const t of TEXTURES) map.get(t.categorie)?.push(t)
  return map
}

// SVG complet (aperçu ou rasterisation) teinté à `couleur`. La tuile est rendue
// en 3×3 exemplaires décalés (raccord des bords), viewBox 0 0 100 100.
// Couleur validée ici aussi (le serveur l'exige déjà) : elle est insérée telle
// quelle dans le SVG, et une ancienne version de scénario peut en porter une autre.
export function svgTexture(t: Texture, couleurDemandee: string, taille = 100): string {
  const couleur = /^#[0-9a-f]{6}$/i.test(couleurDemandee) ? couleurDemandee : COULEUR_REPLI
  let motif = ''
  for (const dy of [-100, 0, 100]) {
    for (const dx of [-100, 0, 100]) {
      motif += `<g transform="translate(${dx} ${dy})">${t.svg}</g>`
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${taille}" height="${taille}">` +
    `<g fill="${couleur}" stroke="${couleur}">${motif}</g></svg>`
  )
}
