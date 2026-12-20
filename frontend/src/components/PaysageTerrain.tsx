// Bandeau illustré d'une carte de terrain : petit paysage en couches (ciel,
// collines, parcelles), varié de façon déterministe par l'identifiant du
// terrain. Dessin maison, sans asset externe.

const CIELS = ['#dfe9ee', '#e8eadb', '#f1e6d2', '#e4ece0']
const COLLINES = [
  ['#a9c28e', '#7fa36a', '#5d8a54'],
  ['#b7c79a', '#8fae73', '#6b8f4e'],
  ['#c2c49a', '#98a96f', '#76894c'],
  ['#a7bf9a', '#7c9e78', '#56805a'],
]

// Pseudo-aléatoire stable (graine = id du terrain).
function alea(graine: number) {
  let x = (graine * 2654435761) % 4294967296
  return () => {
    x = (x * 1664525 + 1013904223) % 4294967296
    return x / 4294967296
  }
}

export function PaysageTerrain({ id }: { id: number }) {
  const r = alea(id + 7)
  const ciel = CIELS[id % CIELS.length]
  const [c1, c2, c3] = COLLINES[(id * 3) % COLLINES.length]
  const h1 = 34 + r() * 10
  const h2 = 46 + r() * 8
  const soleil = 40 + r() * 220
  const arbres = Array.from({ length: 5 }, () => ({ x: 20 + r() * 280, t: 0.8 + r() * 0.5 }))
  return (
    <svg
      className="paysage-terrain"
      viewBox="0 0 320 96"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect width="320" height="96" fill={ciel} />
      <circle cx={soleil} cy="26" r="11" fill="#f6dc9a" opacity="0.85" />
      <path d={`M0 ${h1} Q 80 ${h1 - 16} 160 ${h1 + 2} T 320 ${h1 - 6} V96 H0z`} fill={c1} />
      <path d={`M0 ${h2 + 6} Q 110 ${h2 - 10} 200 ${h2 + 4} T 320 ${h2} V96 H0z`} fill={c2} />
      {/* Parcelles en bandes, façon carte de jeu. */}
      <path d="M0 74 L120 66 L320 70 V96 H0z" fill={c3} />
      <path
        d="M40 96 L120 66 M150 96 L190 67 M260 96 L250 69"
        stroke="#ffffff"
        strokeOpacity="0.25"
        strokeWidth="1.2"
      />
      {arbres.map((a, i) => (
        <g key={i} transform={`translate(${a.x} ${h2 + 2}) scale(${a.t})`}>
          <path d="M0 0v7" stroke="#6f5232" strokeWidth="1.6" />
          <circle cx="0" cy="-3" r="5" fill={c3} />
        </g>
      ))}
    </svg>
  )
}
