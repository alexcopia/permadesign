import type { Catalogue, ScenarioDetail } from '../api/client'
import { useTerrain } from '../api/hooks'
import { contourMonde, mesureGeometrie } from '../canvas/geometrieUtils'
import { useUIStore } from '../state/uiStore'
import { bilanEchanges, fluxEtablis } from '../utils/echanges'
import { TERRAIN_INTEGRE } from '../utils/territoire'
import { formatterLongueurM, formatterSurfaceTerritoire } from '../utils/unites'
import { Compteur } from './BarreRessources'

const CONTINUITES = new Set(['haie', 'bande_boisee', 'corridor_ecologique'])

// Compteurs d'un territoire, à la place des indicateurs d'un design de terrain.
export function BarreTerritoire({
  scenario,
  catalogue,
  nbSignalements,
}: {
  scenario: ScenarioDetail
  catalogue: Catalogue
  nbSignalements: number
}) {
  const { data: territoire } = useTerrain(scenario.terrain_id)
  const unites = useUIStore((s) => s.unites)
  const cellule = territoire?.taille_cellule_m ?? 1
  const terrains = scenario.elements.filter((e) => e.type_catalogue === TERRAIN_INTEGRE)
  const surface = terrains.reduce((s, e) => s + (mesureGeometrie(e.geometrie)?.valeur ?? 0), 0) * cellule ** 2
  const slugsCommuns = new Set(catalogue.types.filter((t) => t.categories_menu.includes('communs')).map((t) => t.slug))
  const communs = scenario.elements.filter((e) => slugsCommuns.has(e.type_catalogue))
  const continuites = scenario.elements.filter((e) => CONTINUITES.has(e.type_catalogue) && e.geometrie.type === 'ligne')
  const longueur =
    continuites.reduce((total, e) => {
      const points = contourMonde(e.geometrie)
      return total + points.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - points[i].x, p.y - points[i].y), 0)
    }, 0) * cellule
  const bilan = bilanEchanges(scenario.elements, scenario.flux)
  const demandees = bilan.filter((b) => b.totalBesoins > 0)
  const couvertes = demandees.filter((b) => b.manque === 0)

  return (
    <div className="barre-ressources" aria-label="Ressources du territoire">
      <Compteur
        icone="elements"
        teinte="#7d7a70"
        valeur={String(terrains.length)}
        libelle="Terrains intégrés"
        detail={<span>{formatterSurfaceTerritoire(surface, unites)} en tout</span>}
        panneau="calques"
      />
      <Compteur
        icone="echanges"
        teinte="#7a4e2a"
        valeur={String(fluxEtablis(scenario.elements, scenario.flux).length)}
        libelle="Flux d’échanges"
        detail={<span>Entre terrains, communs et pôles</span>}
        panneau="echanges"
      />
      <Compteur
        icone="autonomie"
        teinte="#3d6b99"
        valeur={demandees.length > 0 ? `${couvertes.length}/${demandees.length}` : '—'}
        libelle="Besoins couverts"
        detail={
          <span>
            {demandees.length > 0
              ? 'Ressources dont tous les besoins chiffrés sont couverts par des flux'
              : 'Aucun besoin chiffré : renseignez-les dans la fiche des terrains'}
          </span>
        }
        panneau="echanges"
      />
      <Compteur
        icone="travail"
        teinte="#b88a2e"
        valeur={String(communs.length)}
        libelle="Communs"
        detail={<span>Infrastructures partagées</span>}
        panneau="calques"
      />
      <Compteur
        icone="ecologique"
        teinte="#5d8a54"
        valeur={formatterLongueurM(longueur, unites)}
        libelle="Continuités écologiques"
        detail={<span>Haies, bandes boisées et corridors tracés sur le territoire</span>}
        panneau="calques"
      />
      <span className="flexible" />
      <Compteur
        icone="signalements"
        teinte={nbSignalements > 0 ? '#3d6b99' : '#8d8577'}
        valeur={String(nbSignalements)}
        libelle="Signalements"
        detail={<span>Signalements en attente de traitement</span>}
        panneau="signalements"
        alerte={nbSignalements > 0}
      />
    </div>
  )
}
