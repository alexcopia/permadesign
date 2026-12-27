// Matériau du sol 3D : ombrage du relief (soleil fixe au nord-ouest, convention
// cartographique), parcelle claire / alentours assombris (attribut `masque`),
// grille de conception tracée en shader dans le repère de grille (rotation et
// taille de cellule comprises, estompée quand les cellules deviennent trop
// petites à l'écran), isolignes d'altitude réelle et, au besoin, teinte du
// modelé (attribut `delta` : déblai en ocre-rouge, remblai en bleu), sous le calque du
// cadastre s'il est affiché (`poserCadastre`).
//
// Les couleurs sont passées telles quelles (Canvas r3f en `flat` + `linear`),
// comme dans la palette 2D (iconRegistry).

import { Color, ShaderMaterial, type Texture, Vector3, Vector4 } from 'three'

import { COULEUR_GRILLE, COULEUR_SOL } from '../canvas/iconRegistry'
import type { EmpriseLocale } from '../utils/cadastre'

const COULEUR_HORS_PARCELLE = 0xc9c3b2
const COULEUR_ISOLIGNE = 0x8a6d4b
export const COULEUR_DEBLAI = 0xc0603a
export const COULEUR_REMBLAI = 0x4f7fae

export interface ParametresSol {
  tailleCellule: number
  rotationDeg: number
  altitudeReference: number
  exageration: number
  pasIsolignes: number // m ; 0 = masquées
  grille?: boolean // grille de conception (défaut : oui)
  deblaiRemblai?: boolean // teinte du modelé (défaut : non)
}

const VERTEX = /* glsl */ `
  attribute float masque;
  attribute float delta;
  varying vec3 vNormale;
  varying vec3 vPosition;
  varying float vMasque;
  varying float vDelta;
  void main() {
    vNormale = normal;
    vPosition = position;
    vMasque = masque;
    vDelta = delta;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const FRAGMENT = /* glsl */ `
  uniform vec3 uSoleil;
  uniform vec3 uCouleurSol;
  uniform vec3 uCouleurHors;
  uniform vec3 uCouleurGrille;
  uniform vec3 uCouleurIsoligne;
  uniform float uCos;
  uniform float uSin;
  uniform float uTaille;
  uniform float uAltRef;
  uniform float uExag;
  uniform float uPasIso;
  uniform float uGrille;
  uniform float uModele;
  uniform vec3 uCouleurDeblai;
  uniform vec3 uCouleurRemblai;
  uniform sampler2D uImageCadastre;
  uniform vec4 uEmpriseCadastre; // est min, nord min, largeur, hauteur (m)
  uniform float uOpaciteCadastre;
  varying vec3 vNormale;
  varying vec3 vPosition;
  varying float vMasque;
  varying float vDelta;

  // Intensité (0..1) d'un réseau de lignes entières, épaisseur ~1 px.
  float lignes(vec2 v) {
    vec2 d = abs(fract(v - 0.5) - 0.5) / max(fwidth(v), vec2(1e-6));
    return 1.0 - min(min(d.x, d.y), 1.0);
  }

  void main() {
    vec3 n = normalize(vNormale);
    // Ombrage normalisé : un sol plat garde sa couleur, les versants au soleil
    // s'éclaircissent, les versants à l'ombre s'assombrissent.
    float lumiere = clamp(0.35 + 0.65 * dot(n, uSoleil) / uSoleil.y, 0.35, 1.12);
    vec3 couleur = mix(uCouleurHors, uCouleurSol, vMasque);

    // Repère de grille : est = x, nord = −z (voir relief.ts).
    float est = vPosition.x;
    float nord = -vPosition.z;
    vec2 g = vec2(est * uCos + nord * uSin, est * uSin - nord * uCos) / uTaille;
    float densite = max(fwidth(g).x, fwidth(g).y);
    float fondu = 1.0 - smoothstep(0.12, 0.3, densite);
    couleur = mix(couleur, uCouleurGrille * 0.92, lignes(g) * fondu * vMasque * 0.9 * uGrille);

    if (uPasIso > 0.0) {
      float altitude = vPosition.y / uExag + uAltRef;
      float a = altitude / uPasIso;
      float d = abs(fract(a - 0.5) - 0.5) / max(fwidth(a), 1e-6);
      couleur = mix(couleur, uCouleurIsoligne, (1.0 - min(d, 1.0)) * 0.55);
    }
    if (uModele > 0.0) {
      // Intensité selon |Δz| (pleine à 0,5 m), invisible sous 2 cm : limite le
      // halo dû à l'interpolation entre nœuds du maillage (pas du MNT).
      float t = smoothstep(0.02, 0.08, abs(vDelta)) * (0.3 + 0.45 * clamp(abs(vDelta) / 0.5, 0.0, 1.0));
      couleur = mix(couleur, vDelta < 0.0 ? uCouleurDeblai : uCouleurRemblai, t);
    }
    if (uOpaciteCadastre > 0.0) {
      vec2 uv = (vec2(est, nord) - uEmpriseCadastre.xy) / uEmpriseCadastre.zw;
      vec4 c = texture2D(uImageCadastre, uv);
      float dedans = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
      couleur = mix(couleur, c.rgb, c.a * uOpaciteCadastre * dedans);
    }
    gl_FragColor = vec4(couleur * lumiere, 1.0);
  }
`

export function creerMateriauSol(p: ParametresSol): ShaderMaterial {
  const t = (p.rotationDeg * Math.PI) / 180
  return new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      // Soleil au nord-ouest (est −, nord + → z −), à 45° de hauteur.
      uSoleil: { value: new Vector3(-1, 1.4, -1).normalize() },
      uCouleurSol: { value: new Color(COULEUR_SOL) },
      uCouleurHors: { value: new Color(COULEUR_HORS_PARCELLE) },
      uCouleurGrille: { value: new Color(COULEUR_GRILLE) },
      uCouleurIsoligne: { value: new Color(COULEUR_ISOLIGNE) },
      uCos: { value: Math.cos(t) },
      uSin: { value: Math.sin(t) },
      uTaille: { value: p.tailleCellule },
      uAltRef: { value: p.altitudeReference },
      uExag: { value: p.exageration },
      uPasIso: { value: p.pasIsolignes },
      uGrille: { value: p.grille === false ? 0 : 1 },
      uModele: { value: p.deblaiRemblai ? 1 : 0 },
      uCouleurDeblai: { value: new Color(COULEUR_DEBLAI) },
      uCouleurRemblai: { value: new Color(COULEUR_REMBLAI) },
      uImageCadastre: { value: null },
      uEmpriseCadastre: { value: new Vector4(0, 0, 1, 1) },
      uOpaciteCadastre: { value: 0 },
    },
  })
}

export function poserCadastre(materiau: ShaderMaterial, image: Texture | null, emprise: EmpriseLocale | null, opacite: number) {
  const u = materiau.uniforms
  u.uImageCadastre.value = image
  if (emprise) {
    const { estMin, estMax, nordMin, nordMax } = emprise
    u.uEmpriseCadastre.value.set(estMin, nordMin, estMax - estMin, nordMax - nordMin)
  }
  u.uOpaciteCadastre.value = image && emprise ? opacite : 0
}
