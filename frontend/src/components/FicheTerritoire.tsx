// Fiches Élément propres au territoire : terrain intégré (boîte grise) et élément d'une
// autre carte.

import { useNavigate } from 'react-router-dom'

import type { Catalogue, ElementScenario, ScenarioDetail } from '../api/client'
import { useTerrain, useTerrains, useTypesFlux } from '../api/hooks'
import { mesureGeometrie } from '../canvas/geometrieUtils'
import { suffixeTerritoire, useOuvrirTerrain } from '../state/contexteTerritoire'
import { useUIStore } from '../state/uiStore'
import { nomAffiche } from '../utils/baissieres'
import { etiquetteFlux } from '../utils/echanges'
import { terrainRepresente } from '../utils/territoire'
import { formatterLongueurM, formatterSurfaceM2, formatterSurfaceTerritoire } from '../utils/unites'
import { VignetteType } from './VignetteType'

function Portrait({ element, catalogue, badge }: { element: ElementScenario; catalogue: Catalogue; badge: string }) {
  const type = catalogue.types.find((t) => t.slug === element.type_catalogue)
  return (
    <div className="fiche-portrait">
      <VignetteType type={type} taille={72} />
      <div className="fiche-identite">
        <span className="fiche-type">{type?.libelle ?? element.type_catalogue}</span>
        <strong className="fiche-nom">{nomAffiche(element, type?.libelle)}</strong>
        <span className="fiche-badges">
          <span>{badge}</span>
        </span>
      </div>
    </div>
  )
}

// En tête de la fiche d'un terrain intégré : ce qu'il est, l'ouvrir, ses échanges.
export function EnteteTerrainIntegre({
  scenario,
  catalogue,
  element,
}: {
  scenario: ScenarioDetail
  catalogue: Catalogue
  element: ElementScenario
}) {
  const ouvrir = useOuvrirTerrain(scenario)
  const { data: territoire } = useTerrain(scenario.terrain_id)
  const { data: terrains } = useTerrains()
  const { data: typesFlux } = useTypesFlux()
  const unites = useUIStore((s) => s.unites)
  const setSelectionFlux = useUIStore((s) => s.setSelectionFlux)
  const id = terrainRepresente(element)
  const accessible = terrains == null || terrains.some((t) => t.id === id)
  const aire = mesureGeometrie(element.geometrie)?.valeur ?? 0
  const interfaces = scenario.elements.filter((e) => e.provenance?.terrain_id === id)
  const nom = (autre: number) => {
    const e = scenario.elements.find((x) => x.id === autre)
    return e ? nomAffiche(e, catalogue.types.find((t) => t.slug === e.type_catalogue)?.libelle) : '?'
  }
  const flux = scenario.flux.filter((f) => f.source_id === element.id || f.destination_id === element.id)

  return (
    <>
      <Portrait element={element} catalogue={catalogue} badge={String(element.attributs?.code ?? '')} />
      <button
        type="button"
        className="primaire"
        disabled={!accessible}
        title={accessible ? 'Aussi par un double-clic sur le plan' : 'Ce terrain ne vous est pas partagé'}
        onClick={() => ouvrir(element)}
      >
        Ouvrir le terrain
      </button>
      {territoire && (
        <p>
          Surface : <strong>{formatterSurfaceTerritoire(aire * territoire.taille_cellule_m ** 2, unites)}</strong>
        </p>
      )}
      <h3>Interfaces</h3>
      {interfaces.length === 0 ? (
        <p className="placeholder">Ni sortie d’eau, ni haie, ni mare en bordure dans son scénario de référence.</p>
      ) : (
        <ul className="liste-interfaces">
          {interfaces.map((e) => (
            <li key={e.id}>
              {e.nom}
              {e.attributs?.nature != null && <span className="hint"> · {String(e.attributs.nature)}</span>}
            </li>
          ))}
        </ul>
      )}
      <h3>Échanges</h3>
      {flux.length === 0 ? (
        <p className="placeholder">Aucun flux ne le relie encore.</p>
      ) : (
        <ul className="liste-interfaces">
          {flux.map((f) => (
            <li key={f.id}>
              <button type="button" className="calque-nom" onClick={() => setSelectionFlux(f.id)}>
                {f.source_id === element.id ? `→ ${nom(f.destination_id)}` : `← ${nom(f.source_id)}`} :{' '}
                {etiquetteFlux(f, typesFlux)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

// Élément d'une autre carte : tout se lit, rien ne se modifie, et l'on peut aller le voir.
export function FicheAssocie({
  scenario,
  catalogue,
  element,
}: {
  scenario: ScenarioDetail
  catalogue: Catalogue
  element: ElementScenario
}) {
  const navigate = useNavigate()
  const { data: terrain } = useTerrain(scenario.terrain_id)
  const unites = useUIStore((s) => s.unites)
  const provenance = element.provenance
  if (!provenance) return null
  const duTerritoire = provenance.echelle === 'territoire'
  const type = catalogue.types.find((t) => t.slug === element.type_catalogue)
  const champs = ((type?.schema_attributs ?? []) as { cle: string; libelle?: string; unite?: string; type: string; masque?: boolean }[])
    .filter((c) => !c.masque && c.type !== 'connecteurs' && element.attributs?.[c.cle] != null)
  const mesure = mesureGeometrie(element.geometrie)
  const cellule = terrain?.taille_cellule_m ?? 1
  const afficher = (v: unknown) =>
    typeof v === 'boolean' ? (v ? 'oui' : 'non') : typeof v === 'number' ? v.toLocaleString('fr-FR') : String(v)
  const suffixe = duTerritoire ? '' : suffixeTerritoire(scenario.terrain_id, scenario.id)
  const cible = provenance.scenario_id != null ? `/scenarios/${provenance.scenario_id}` : `/terrains/${provenance.terrain_id}`

  return (
    <div>
      <Portrait element={element} catalogue={catalogue} badge={duTerritoire ? 'territoire' : provenance.code} />
      <p className="hint lecture-seule">
        {duTerritoire
          ? `Donnée du territoire « ${provenance.nom} », présente sur ce terrain. Elle se modifie depuis le territoire.`
          : `Interface du terrain ${provenance.code} « ${provenance.nom} », d’après son scénario de référence. Elle se modifie depuis ce terrain.`}
      </p>
      {mesure && (
        <p>
          {mesure.type === 'aire' ? 'Surface' : 'Longueur'}{duTerritoire ? ' sur ce terrain' : ''} :{' '}
          <strong>
            {mesure.type === 'aire'
              ? formatterSurfaceM2(mesure.valeur * cellule ** 2, unites)
              : formatterLongueurM(mesure.valeur * cellule, unites)}
          </strong>
        </p>
      )}
      {element.description && <p>{element.description}</p>}
      {champs.length > 0 && (
        <dl className="attributs-lecture">
          {champs.map((c) => (
            <div key={c.cle}>
              <dt>{c.libelle ?? c.cle}</dt>
              <dd>
                {afficher(element.attributs?.[c.cle])}
                {c.unite ? ` ${c.unite}` : ''}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <button type="button" onClick={() => navigate(`${cible}${suffixe}`)}>
        {duTerritoire ? 'Ouvrir le territoire' : 'Ouvrir ce scénario'}
      </button>
    </div>
  )
}
