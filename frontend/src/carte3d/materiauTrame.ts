// Trame d'une contrainte en 3D : bandes au sol, à l'écart et à l'orientation des
// hachures du plan, sur un lavis à peine teinté.

import type { WebGLProgramParametersWithUniforms } from 'three'

import type { RenduSurface } from './rendusElements'

const PART_BANDE = 0.22
const OPACITE_LAVIS = 0.16

// Propriétés à donner au matériau de la surface.
export function tramer({ angle, ecart, croisee }: NonNullable<RenduSurface['trame']>) {
  const a = (angle * Math.PI) / 180
  const nombre = (v: number) => v.toFixed(5)
  // Normale aux bandes, dans le plan du sol (x = est, z = sud).
  const [nx, nz] = [-Math.sin(a), Math.cos(a)].map(nombre)
  const bande = (x: string, z: string) =>
    `step(fract((vSol.x * ${x} + vSol.z * ${z}) / ${nombre(ecart)}), ${nombre(PART_BANDE)})`
  const bandes = croisee ? `max(${bande(nx, nz)}, ${bande(nz, `-1.0 * ${nx}`)})` : bande(nx, nz)
  return {
    onBeforeCompile: (shader: WebGLProgramParametersWithUniforms) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSol;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSol = position;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSol;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>\ndiffuseColor.a *= mix(${nombre(OPACITE_LAVIS)}, 1.0, ${bandes});`,
        )
    },
    // Un programme par trame : sans clé, Three.js réutiliserait le premier compilé.
    customProgramCacheKey: () => `trame-${angle}-${ecart}-${croisee}`,
  }
}
