import type { ElementScenario, TypeCatalogue } from '../api/client'
import type { SystemeUnites } from '../state/uiStore'
import { type Baissiere, nomAffiche, textePente, textePenteInversee } from '../utils/baissieres'
import { formatterLongueurM, formatterSurfaceM2 } from '../utils/unites'
import { mesureGeometrie } from './geometrieUtils'
import { etiquetteSol, ZONE_SOL } from '../utils/sols'

// Fiche d'info suivant le pointeur au survol d'un élément (à la demande, et
// d'office quand les panneaux latéraux sont masqués). Placée au-dessus et à
// droite du pointeur, retournée près des bords du canevas.
export function FicheSurvol({
  element: e,
  x,
  y,
  largeurCanvas,
  type,
  elements,
  tailleCelluleM,
  unites,
  territoire,
  baissiere,
}: {
  element: ElementScenario
  x: number
  y: number
  largeurCanvas: number | null
  type: TypeCatalogue | undefined
  elements: ElementScenario[]
  tailleCelluleM: number
  unites: SystemeUnites
  // Sur un territoire, il n'y a pas de zone permacole à situer.
  territoire: boolean
  baissiere?: Baissiere
}) {
  const mesure = mesureGeometrie(e.geometrie)
  const mesureTxt = mesure
    ? mesure.type === 'aire'
      ? `Surface : ${formatterSurfaceM2(mesure.valeur * tailleCelluleM ** 2, unites)}`
      : `Longueur : ${formatterLongueurM(mesure.valeur * tailleCelluleM, unites)}`
    : null
  // Numéro de la zone elle-même, sinon de la zone permacole qui contient l'élément.
  const zone = e.attributs?.numero_zone != null ? e : elements.find((z) => z.id === e.zone_permacole_id)
  const numZone = zone?.attributs?.numero_zone != null ? Number(zone.attributs.numero_zone) : null
  const estSol = e.type_catalogue === ZONE_SOL
  const flipX = largeurCanvas != null ? x > largeurCanvas - 250 : false
  // Par défaut la fiche est AU-DESSUS du pointeur (meilleure lecture) ; on ne
  // bascule en dessous que près du bord supérieur du canevas.
  const flipY = largeurCanvas != null ? y < 150 : false
  return (
    <div
      className={`survol-carte${flipX ? ' flip-x' : ''}${flipY ? ' flip-y' : ''}`}
      style={{
        left: x,
        top: y,
        transform: `translate(${flipX ? 'calc(-100% - 6px)' : '6px'}, ${flipY ? '6px' : 'calc(-100% - 6px)'})`,
      }}
    >
      <div className="survol-titre">{nomAffiche(e, type?.libelle)}</div>
      {/* Sous-titre : le type de l'élément nommé (le titre le donne sinon) ;
          pas la forme géométrique, sans portée fonctionnelle. */}
      {(nomAffiche(e, undefined) !== e.type_catalogue || e.terrain_id != null) && (
        <div className="survol-sous">
          {[nomAffiche(e, undefined) !== e.type_catalogue && (type?.libelle ?? e.type_catalogue), e.terrain_id != null && (estSol ? 'terrain' : 'préexistant')]
            .filter(Boolean)
            .join(' · ')}
        </div>
      )}
      {mesureTxt && <div className="survol-ligne">{mesureTxt}</div>}
      {baissiere?.pentePct != null && <div className="survol-ligne">{textePente(baissiere)}</div>}
      {baissiere?.pentesInversees.map((p, i) => (
        <div key={i} className="survol-ligne survol-alerte">
          ⚠ {textePenteInversee(p)}
        </div>
      ))}
      {e.provenance ? (
        <div className="survol-ligne">
          {e.provenance.echelle === 'territoire' ? 'Territoire' : 'Terrain'} : {e.provenance.nom}
        </div>
      ) : (
        (estSol || !territoire) && (
          <div className="survol-ligne">
            {estSol
              ? `Sol : ${etiquetteSol(e)}`
              : `Zone permacole : ${numZone != null ? `Z${numZone.toLocaleString('fr-FR')}` : '—'}`}
          </div>
        )
      )}
      {e.description && <div className="survol-desc">{e.description}</div>}
    </div>
  )
}
