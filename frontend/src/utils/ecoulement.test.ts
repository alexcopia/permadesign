import { describe, expect, it } from 'vitest'

import type { ReliefTerrain } from '../api/client'
import { altitudeLocale } from './altitude'
import { adapterAuRelief, type Ouvrage, type Trace, tracerEcoulement } from './ecoulement'
import { grilleVersLocal, localVersGrille, type PointLocal } from './geo'

// Relief synthétique de 60 m × 60 m au pas de 0,5 m, est 0..60, nord 0..−60.
const COTE = 60
const PAS = 0.5
const N = COTE / PAS + 1
function relief(z: (est: number, nord: number) => number): ReliefTerrain {
  const altitudes = new Float32Array(N * N)
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) altitudes[i * N + j] = z(j * PAS, -i * PAS)
  const mnt = { pas_m: PAS, origine_est_m: 0, origine_nord_m: 0, nb_colonnes: N, nb_lignes: N }
  return { mnt: mnt as ReliefTerrain['mnt'], altitudes }
}

const REPERE = { taille_cellule_m: 0.4, rotation_deg: 0 }
const grille = (est: number, nord: number, repere = REPERE) => localVersGrille({ est, nord }, repere)
const local = (trace: Trace, repere = REPERE): PointLocal[] =>
  trace.map(([x, y]) => grilleVersLocal({ x, y }, repere))
const enTrace = (points: [number, number][], repere = REPERE): Trace =>
  points.map(([e, n]) => grille(e, n, repere)).map((p) => [p.x, p.y])
// Parcelle : 5 m en retrait du relief.
const parcelle = (repere = REPERE) => enTrace([[5, -5], [55, -5], [55, -55], [5, -55]], repere)

function remontee(r: ReliefTerrain, points: PointLocal[]): number {
  const z = points.map((p) => altitudeLocale(r, p))
  return z.reduce((s, v, i) => s + (i > 0 ? Math.max(0, v - z[i - 1]) : 0), 0)
}

describe('tracerEcoulement', () => {
  it('descend tout droit dans la plus grande pente, même en biais de la grille', () => {
    // Pente de 10 % vers 30° au sud de l'est : ni un axe, ni une diagonale.
    const a = -Math.PI / 6
    const r = relief((e, n) => 100 - 0.1 * (e * Math.cos(a) + n * Math.sin(a)))
    const e = tracerEcoulement(grille(10, -20), r, [], REPERE, parcelle())!
    expect(e.fin).toBe('limite')
    const points = local(e.trace)
    const fin = points[points.length - 1]
    expect((Math.atan2(fin.nord + 20, fin.est - 10) * 180) / Math.PI).toBeCloseTo(-30, 0)
    expect(fin.est).toBeGreaterThan(54)
    expect(fin.est).toBeLessThan(56.5)
  })

  it('part exactement de la source et suit le fond d’un vallon sinueux', () => {
    const lit = (e: number) => -30 + 6 * Math.sin(e / 8)
    const r = relief((e, n) => 100 - 0.05 * e + 0.15 * Math.abs(n - lit(e)))
    const source = grille(8, -20)
    const e = tracerEcoulement(source, r, [], REPERE, parcelle())!
    expect(e.trace[0][0]).toBeCloseTo(source.x, 1)
    expect(e.trace[0][1]).toBeCloseTo(source.y, 1)
    const dansLit = local(e.trace).filter((p) => p.est > 20)
    expect(dansLit.length).toBeGreaterThan(5)
    for (const p of dansLit) expect(Math.abs(p.nord - lit(p.est))).toBeLessThan(1.5)
  })

  it('déborde d’un creux peu profond et continue sa descente', () => {
    const creux = (e: number, n: number) => Math.exp(-((e - 25) ** 2 + (n + 30) ** 2) / 8)
    const r = relief((e, n) => 100 - 0.05 * e + 0.05 * Math.abs(n + 30) - 0.5 * creux(e, n))
    const e = tracerEcoulement(grille(10, -30), r, [], REPERE, parcelle())!
    expect(e.fin).toBe('limite')
    expect(Math.max(...local(e.trace).map((p) => p.est))).toBeGreaterThan(54)
  })

  it('s’arrête dans une cuvette profonde', () => {
    const r = relief((e, n) => 100 + 0.1 * Math.hypot(e - 30, n + 30))
    const e = tracerEcoulement(grille(15, -20), r, [], REPERE, parcelle())!
    expect(e.fin).toBe('cuvette')
    const fin = local(e.trace).at(-1)!
    expect(Math.hypot(fin.est - 30, fin.nord + 30)).toBeLessThan(1)
  })

  it('rien à tracer : source au fond d’une cuvette, ou hors du relief', () => {
    const r = relief((e, n) => 100 + 0.1 * Math.hypot(e - 30, n + 30))
    expect(tracerEcoulement(grille(30, -30), r, [], REPERE, parcelle())).toBeNull()
    expect(tracerEcoulement(grille(-10, 10), r, [], REPERE, parcelle())).toBeNull()
  })

  it('tient compte de la rotation de la grille par rapport au nord', () => {
    const repere = { taille_cellule_m: 0.4, rotation_deg: 35 }
    const r = relief((_, n) => 100 + 0.1 * n) // descend vers le sud
    const e = tracerEcoulement(grille(30, -20, repere), r, [], repere, parcelle(repere))!
    const points = local(e.trace, repere)
    for (const p of points) expect(p.est).toBeCloseTo(30, 0)
    expect(points.at(-1)!.nord).toBeLessThan(-54)
  })
})

describe('adapterAuRelief', () => {
  const lit = (e: number) => -30 + 3 * Math.sin(e / 6)
  const vallon = relief((e, n) => 100 - 0.03 * e + 0.2 * Math.min(Math.abs(n - lit(e)), 8))

  it('rejoint le fond du vallon en gardant l’extrémité amont', () => {
    const avant = enTrace([[8, -33], [50, -33]])
    const apres = adapterAuRelief(avant, vallon, [], REPERE, 'courbe')!
    expect(apres[0][0]).toBeCloseTo(avant[0][0], 1)
    expect(apres[0][1]).toBeCloseTo(avant[0][1], 1)
    const points = local(apres)
    // L'extrémité aval a glissé dans le lit, sans raccourcir le ruisseau.
    expect(points.at(-1)!.est).toBeGreaterThan(48.5)
    for (const p of points.filter((q) => q.est > 16)) {
      expect(Math.abs(p.nord - lit(p.est))).toBeLessThan(1.2)
    }
    expect(remontee(vallon, points)).toBeLessThan(0.15)
  })

  it('conserve le sens d’un tracé dessiné de l’aval vers l’amont', () => {
    const avant = enTrace([[50, -33], [8, -33]])
    const points = local(adapterAuRelief(avant, vallon, [], REPERE, 'courbe')!)
    expect(points[0].est).toBeGreaterThan(48)
    expect(points.at(-1)!.est).toBeCloseTo(8, 1)
  })

  it('ne dérive pas quand on l’applique de nouveau', () => {
    const une = adapterAuRelief(enTrace([[8, -33], [50, -33]]), vallon, [], REPERE, 'courbe')!
    const deux = local(adapterAuRelief(une, vallon, [], REPERE, 'courbe')!)
    for (const p of deux.filter((q) => q.est > 16)) expect(Math.abs(p.nord - lit(p.est))).toBeLessThan(1.2)
  })

  it('sur sol plat, garde le tracé', () => {
    const points = local(adapterAuRelief(enTrace([[10, -30], [50, -30]]), relief(() => 100), [], REPERE, 'courbe')!)
    for (const p of points) expect(p.nord).toBeCloseTo(-30, 0)
    expect(points.at(-1)!.est).toBeCloseTo(50, 0)
  })

  it('refuse un tracé trop court ou hors du relief', () => {
    expect(adapterAuRelief(enTrace([[10, -30], [10.3, -30]]), vallon, [], REPERE, 'courbe')).toBeNull()
    expect(adapterAuRelief(enTrace([[10, -30], [90, -30]]), vallon, [], REPERE, 'courbe')).toBeNull()
  })
})

describe('relief du design : ouvrages', () => {
  // Patch Δz au pas de 20 cm sur tout le relief synthétique.
  const PAS_FIN = 0.2
  const M = COTE / PAS_FIN + 1
  function ouvrage(dz: (est: number, nord: number) => number, conduitEau = true): Ouvrage {
    const deltas = new Float32Array(M * M)
    for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) deltas[i * M + j] = dz(j * PAS_FIN, -i * PAS_FIN)
    return { pas_m: PAS_FIN, origine_est_m: 0, origine_nord_m: 0, nb_colonnes: M, nb_lignes: M, deltas, conduitEau }
  }
  // Baissière est-ouest à `nord`, bourrelet au sud (aval) : profil du serveur
  // (services/modele_terrain.py), en largeur et profondeur données.
  const baissiere = (estMin: number, estMax: number, nord: number, largeur = 0.6, profondeur = 0.4) => {
    const parabole = (e: number, n: number, axe: number) => {
      const d = Math.hypot(e - Math.min(Math.max(e, estMin), estMax), n - axe) / (largeur / 2)
      return d < 1 ? profondeur * (1 - d * d) : 0
    }
    return ouvrage((e, n) => parabole(e, n, nord - largeur) - parabole(e, n, nord))
  }
  // Longueur (m) parcourue dans le creux d'une baissière d'axe `nord`.
  const longueurDans = (points: PointLocal[], nord: number) =>
    points.reduce((l, p, i) => {
      const a = points[i - 1]
      return a && Math.abs(p.nord - nord) < 0.35 && Math.abs(a.nord - nord) < 0.35
        ? l + Math.hypot(p.est - a.est, p.nord - a.nord)
        : l
    }, 0)
  // Versant sud à 10 %, qui penche légèrement vers l'est (2 %).
  const versant = relief((e, n) => 100 + 0.1 * n - 0.02 * e)

  it('l’eau de la source suit la baissière jusqu’à son bout le plus bas', () => {
    const source = grille(28, -15)
    const sans = local(tracerEcoulement(source, versant, [], REPERE, parcelle())!.trace)
    expect(longueurDans(sans, -30)).toBe(0)

    const e = tracerEcoulement(source, versant, [baissiere(20, 40, -30)], REPERE, parcelle())!
    const points = local(e.trace)
    // Entrée vers est 31, sortie à l'extrémité est (40), puis la descente reprend.
    expect(longueurDans(points, -30)).toBeGreaterThan(5)
    expect(Math.max(...points.filter((p) => p.nord > -32).map((p) => p.est))).toBeGreaterThan(39)
    expect(e.fin).toBe('limite')
    expect(points.at(-1)!.nord).toBeLessThan(-54)
  })

  it('même quand le bourrelet s’abaisse dans un creux du terrain', () => {
    const vallon = relief((e, n) => 100 + 0.1 * n + 0.3 * Math.min(1, Math.abs(e - 30) / 6))
    const e = tracerEcoulement(grille(30, -15), vallon, [baissiere(24, 34, -30)], REPERE, parcelle())!
    expect(longueurDans(local(e.trace), -30)).toBeGreaterThan(2)
    expect(e.fin).toBe('limite')
  })

  it('s’arrête dans un ouvrage trop profond pour déborder', () => {
    const e = tracerEcoulement(grille(28, -15), versant, [baissiere(20, 40, -30, 3, 2.5)], REPERE, parcelle())!
    expect(e.fin).toBe('cuvette')
    expect(Math.abs(local(e.trace).at(-1)!.nord + 30)).toBeLessThan(1)
  })

  it('traverse une mare et en ressort par son point bas', () => {
    const mare = ouvrage((e, n) => -Math.min(1, Math.max(0, 5 - Math.hypot(e - 30, n + 30)) / 3))
    const e = tracerEcoulement(grille(28, -15), versant, [mare], REPERE, parcelle())!
    expect(e.fin).toBe('limite')
    expect(local(e.trace).some((p) => Math.hypot(p.est - 30, p.nord + 30) < 4)).toBe(true)
  })

  it('un terrassement est un nouveau sol : l’eau suit sa pente', () => {
    // Le sol est remodelé pour pencher vers l'est au lieu du sud.
    const talus = ouvrage((e, n) => 0.1 * (-n - 15) - 0.1 * (e - 28), false)
    const e = tracerEcoulement(grille(28, -15), versant, [talus], REPERE, parcelle())!
    const fin = local(e.trace).at(-1)!
    expect(fin.est).toBeGreaterThan(54)
    expect(fin.nord).toBeCloseTo(-15, 0)
  })

  it('un ruisseau recalé emprunte la baissière qu’il croise', () => {
    const avant = enTrace([[24, -14], [28, -46]])
    const ouvrages = [baissiere(18, 32, -30)]
    const points = local(adapterAuRelief(avant, versant, ouvrages, REPERE, 'courbe')!)
    expect(longueurDans(points, -30)).toBeGreaterThan(2.5)
    expect(points.at(-1)!.nord).toBeLessThan(-44)
    // Il en sort par un bout, sans franchir le bourrelet.
    const traversee = points.findIndex((p) => p.nord < -30.6)
    expect(points[traversee].est).toBeGreaterThan(31.5)
  })

  it('une baissière bien plus longue que le ruisseau ne l’empêche pas de rejoindre l’aval', () => {
    const avant = enTrace([[28, -24], [28, -36]])
    const points = local(adapterAuRelief(avant, versant, [baissiere(6, 54, -30)], REPERE, 'courbe')!)
    expect(points.at(-1)!.nord).toBeCloseTo(-36, 0)
    for (const p of points) expect(Math.abs(p.est - 28)).toBeLessThan(7)
  })

  it('un ruisseau qui se jette dans une mare s’y termine', () => {
    const mare = ouvrage((e, n) => -Math.min(1, Math.max(0, 5 - Math.hypot(e - 30, n + 40)) / 3))
    const fin = local(adapterAuRelief(enTrace([[28, -15], [30, -40]]), versant, [mare], REPERE, 'courbe')!).at(-1)!
    expect(Math.hypot(fin.est - 30, fin.nord + 40)).toBeLessThan(5)
  })
})
