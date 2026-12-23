import { type ReactNode, useRef, useState } from 'react'

import {
  api,
  type Annotation,
  type Catalogue,
  type ElementScenario,
  type FluxScenario,
  type Perspective,
  type ScenarioDetail,
} from '../api/client'
import {
  useCreerPerspective,
  useModifierAnnotation,
  useModifierElement,
  useModifierFlux,
  useRegrouperElements,
  useRenommerPerspective,
  useSupprimerPerspective,
  useTypesFlux,
} from '../api/hooks'
import {
  commandeCreation,
  commandeModif,
  commandeSuppression,
  useHistoriqueStore,
} from '../state/historique'
import { analysePerspectives } from '../state/perspectives'
import {
  ECHANGES,
  KEYLINES,
  type PerspectiveTerritoire,
  perspectivesTerritoire,
  SECTEURS,
} from '../state/perspectivesTerritoire'
import { useUIStore } from '../state/uiStore'
import { cleAnnotation, cleElement, cleFlux } from '../utils/visibiliteLocale'
import { nomAffiche } from '../utils/baissieres'
import { etiquetteSol } from '../utils/sols'
import { OutilOmbres } from './OutilOmbres'

// Panneau de perspectives (accordéons verticaux). Perspectives par défaut,
// calculées et non éditables : guildes (GLD), infrastructures (WRK/CMP/ELT/GNR),
// zones (sous-perspectives permacoles/fonctionnelles), flux, annotations,
// topologie (relief et eau) — un élément peut relever de plusieurs vues à la
// fois. Plus des perspectives personnalisées
// (groupes nommés d'éléments) créées/supprimées ici et alimentées par le menu
// contextuel du canvas.

// ● tout visible · ○ tout caché · ◐ mixte · null si vide.
function oeilGroupe(visibles: boolean[]): string | null {
  if (visibles.length === 0) return null
  if (visibles.every(Boolean)) return '●'
  if (visibles.some(Boolean)) return '◐'
  return '○'
}

export function LayersPanel({
  scenario,
  catalogue,
  peutEditer = true,
  masquageEnregistre = peutEditer,
  territoire = false,
  nbAssocies = 0,
  onIntegrer = null,
}: {
  scenario: ScenarioDetail
  catalogue: Catalogue
  peutEditer?: boolean
  // Masquer / afficher est toujours possible. En tenant le stylo, la visibilité
  // est enregistrée (quels que soient le zoom, le moteur ou la vue) ; sinon
  // elle reste locale à l'affichage (utils/visibiliteLocale.ts).
  masquageEnregistre?: boolean
  // Perspectives d'un territoire, à la place de celles d'un design de terrain.
  territoire?: boolean
  // Éléments venus d'autres cartes : montrés ou masqués ensemble.
  nbAssocies?: number
  onIntegrer?: (() => void) | null
}) {
  const selectionIds = useUIStore((s) => s.selectionIds)
  const setSelection = useUIStore((s) => s.setSelection)
  const selectionFluxId = useUIStore((s) => s.selectionFluxId)
  const setSelectionFlux = useUIStore((s) => s.setSelectionFlux)
  const demanderCentrage = useUIStore((s) => s.demanderCentrage)
  // Sélection depuis le panneau Perspectives : sélectionne ET recentre le
  // canevas sur la cible (contrairement au clic direct sur le canevas).
  const selectionnerElement = (id: number) => {
    setSelection([id])
    demanderCentrage({ type: 'element', id })
  }
  const selectionnerFlux = (id: number) => {
    setSelectionFlux(id)
    demanderCentrage({ type: 'flux', id })
  }
  const modifier = useModifierElement(scenario.id)
  const modifierFlux = useModifierFlux(scenario.id)
  const regrouper = useRegrouperElements(scenario.id)
  const creerPerspective = useCreerPerspective(scenario.id)
  const renommerPerspective = useRenommerPerspective(scenario.id)
  const supprimerPerspective = useSupprimerPerspective(scenario.id)
  const modifierAnnotation = useModifierAnnotation(scenario.id)
  const enregistrer = useHistoriqueStore((s) => s.enregistrer)
  const afficherVecteursPente = useUIStore((s) => s.afficherVecteursPente)
  const setAfficherVecteursPente = useUIStore((s) => s.setAfficherVecteursPente)
  const afficherSols = useUIStore((s) => s.afficherSols)
  const setAfficherSols = useUIStore((s) => s.setAfficherSols)
  const { data: typesFlux } = useTypesFlux()
  const setVisibiliteLocale = useUIStore((s) => s.setVisibiliteLocale)
  const perspectiveIsolee = useUIStore((s) => s.perspectiveIsolee)
  const isolerPerspective = useUIStore((s) => s.isolerPerspective)
  const desarmerOutil = useUIStore((s) => s.desarmerOutil)
  const afficherAssocies = useUIStore((s) => s.afficherAssocies)
  const basculerAssocies = useUIStore((s) => s.basculerAssocies)
  // L'outil en main ne relève peut-être plus de ce qui est affiché.
  const changerIsolement = (cle: string | null) => {
    desarmerOutil()
    isolerPerspective(cle)
  }

  // On suit les accordéons *fermés* : ainsi toute perspective (dont les
  // nouvelles) est ouverte par défaut.
  const [fermes, setFermes] = useState<Set<string>>(new Set())
  const estOuvert = (cle: string) => !fermes.has(cle)
  const basculerOuvert = (cle: string) =>
    setFermes((s) => {
      const n = new Set(s)
      n.has(cle) ? n.delete(cle) : n.add(cle)
      return n
    })
  const [nouveauNom, setNouveauNom] = useState('')
  // Édition inline du nom d'une perspective personnalisée (clé = `custom-<id>`).
  const [enEdition, setEnEdition] = useState<string | null>(null)
  const [nomEdition, setNomEdition] = useState('')
  const annulerEdition = useRef(false)
  // Perspective en attente de confirmation de suppression (popup).
  const [aSupprimer, setASupprimer] = useState<Perspective | null>(null)

  const typesParSlug = new Map(catalogue.types.map((t) => [t.slug, t]))
  const elementsParId = new Map(scenario.elements.map((e) => [e.id, e]))
  const libelleType = (e: ElementScenario) =>
    nomAffiche(e, typesParSlug.get(e.type_catalogue)?.libelle)
  const libelleFlux = (f: FluxScenario) =>
    f.type_flux_libre ||
    typesFlux?.find((t) => t.slug === f.type_flux_id)?.libelle ||
    f.type_flux_id ||
    'flux'
  const nomElement = (id: number) => {
    const e = elementsParId.get(id)
    return e ? libelleType(e) : `#${id}`
  }

  // Répartition dans les perspectives par défaut (logique partagée avec le rapport).
  const { guildes, infrastructures, zonesPermacoles, zonesFonctionnelles, zonesSol, topologie, relief, hydrographie } =
    analysePerspectives(scenario, catalogue)
  const toutesZones = [...zonesPermacoles, ...zonesFonctionnelles]

  const titreOeil = (action: string) =>
    masquageEnregistre ? action : `${action} (affichage seulement : non enregistré dans le scénario)`

  // Rend visibles (ou masque) éléments, flux et annotations : enregistré en
  // tenant le stylo, local à l'affichage sinon.
  const appliquerVisibilite = (
    visible: boolean,
    els: ElementScenario[],
    fs: FluxScenario[] = [],
    as: Annotation[] = [],
  ) => {
    const [e2, f2, a2] = [els, fs, as].map((l) =>
      (l as { visible: boolean }[]).filter((o) => o.visible !== visible),
    ) as [ElementScenario[], FluxScenario[], Annotation[]]
    if (!masquageEnregistre) {
      setVisibiliteLocale(
        [
          ...e2.map((e) => cleElement(e.id)),
          ...f2.map((f) => cleFlux(f.id)),
          ...a2.map((a) => cleAnnotation(a.id)),
        ],
        visible,
      )
      return
    }
    for (const e of e2) modifier.mutate({ elementId: e.id, data: { visible } })
    for (const f of f2) modifierFlux.mutate({ fluxId: f.id, data: { visible } })
    for (const a of a2) modifierAnnotation.mutate({ annotationId: a.id, data: { visible } })
  }
  const basculerEls = (els: ElementScenario[]) => appliquerVisibilite(!els.every((e) => e.visible), els)
  const basculerFlux = (fs: FluxScenario[]) => appliquerVisibilite(!fs.every((f) => f.visible), [], fs)
  const basculerAnnotations = (as: Annotation[]) =>
    appliquerVisibilite(!as.every((a) => a.visible), [], [], as)

  const apercuAnnotation = (a: Annotation) => {
    const ligne =
      a.texte
        .replace(/[#>*`_[\]()-]/g, ' ')
        .split('\n')
        .map((s) => s.trim())
        .find(Boolean) ?? ''
    return ligne.length > 34 ? `${ligne.slice(0, 34)}…` : ligne || '(vide)'
  }

  const rangElement = (e: ElementScenario) => (
    <div key={e.id} className={`calque-ligne${selectionIds.includes(e.id) ? ' actif' : ''}`}>
      <button
        type="button"
        className="calque-oeil"
        title={titreOeil(e.visible ? 'Masquer' : 'Afficher')}
        onClick={() => appliquerVisibilite(!e.visible, [e])}
      >
        {e.visible ? '●' : '○'}
      </button>
      <button type="button" className="calque-nom" onClick={() => selectionnerElement(e.id)}>
        {libelleType(e)}
        {e.categorie_erp === 'ELT' && ' (ELT)'}
        {e.terrain_id != null && !territoire && ' (préexistant)'}
      </button>
    </div>
  )

  // Zone de sol : montrée ou masquée avec les autres, par le calque.
  const rangSol = (e: ElementScenario) => (
    <div key={e.id} className={`calque-ligne${selectionIds.includes(e.id) ? ' actif' : ''}`}>
      <button type="button" className="calque-nom" onClick={() => selectionnerElement(e.id)}>
        {e.nom ? `${e.nom} (${etiquetteSol({ ...e, nom: null })})` : etiquetteSol(e)}
      </button>
    </div>
  )

  const rangFlux = (f: FluxScenario) => (
    <div key={`f${f.id}`} className={`calque-ligne${selectionFluxId === f.id ? ' actif' : ''}`}>
      <button
        type="button"
        className="calque-oeil"
        title={titreOeil(f.visible ? 'Masquer' : 'Afficher')}
        onClick={() => appliquerVisibilite(!f.visible, [], [f])}
      >
        {f.visible ? '●' : '○'}
      </button>
      <button type="button" className="calque-nom" onClick={() => selectionnerFlux(f.id)}>
        {libelleFlux(f)} : {nomElement(f.source_id)} → {nomElement(f.destination_id)}
      </button>
    </div>
  )

  const rangAnnotation = (a: Annotation) => (
    <div key={`a${a.id}`} className="calque-ligne">
      <button
        type="button"
        className="calque-oeil"
        title={titreOeil(a.visible ? 'Masquer' : 'Afficher')}
        onClick={() => appliquerVisibilite(!a.visible, [], [], [a])}
      >
        {a.visible ? '●' : '○'}
      </button>
      <button
        type="button"
        className="calque-nom"
        onClick={() => selectionnerElement(a.element_id)}
        title={`Annotation sur ${nomElement(a.element_id)}`}
      >
        {apercuAnnotation(a)}
      </button>
    </div>
  )

  const terminerEdition = (onRenommer: (nom: string) => void, ancien: string) => {
    setEnEdition(null)
    if (annulerEdition.current) {
      annulerEdition.current = false
      return
    }
    const nom = nomEdition.trim()
    if (nom && nom !== ancien) onRenommer(nom)
  }

  const enTete = (
    cle: string,
    titre: string,
    compte: number,
    oeil: string | null,
    onOeil: () => void,
    options: {
      niveau?: number
      onSupprimer?: () => void
      onRenommer?: (nom: string) => void
      isolable?: boolean
    } = {},
  ) => {
    const enCours = !!options.onRenommer && enEdition === cle
    return (
      <div className={`perspective-entete niveau-${options.niveau ?? 0}`}>
        {enCours ? (
          <input
            className="perspective-titre-edit"
            value={nomEdition}
            autoFocus
            onChange={(e) => setNomEdition(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              else if (e.key === 'Escape') {
                annulerEdition.current = true
                e.currentTarget.blur()
              }
            }}
            onBlur={() => terminerEdition(options.onRenommer!, titre)}
          />
        ) : (
          <button type="button" className="perspective-titre" onClick={() => basculerOuvert(cle)}>
            <span className="chevron">{estOuvert(cle) ? '▾' : '▸'}</span>
            {titre}
            <span className="compte">{compte}</span>
          </button>
        )}
        {options.onRenommer && !enCours && (
          <button
            type="button"
            className="calque-editer"
            title="Renommer la perspective"
            onClick={() => {
              setNomEdition(titre)
              setEnEdition(cle)
            }}
          >
            ✎
          </button>
        )}
        {options.onSupprimer && (
          <button
            type="button"
            className="calque-suppr"
            title="Supprimer la perspective"
            onClick={options.onSupprimer}
          >
            ×
          </button>
        )}
        {options.isolable && (
          <button
            type="button"
            className={`calque-isoler${perspectiveIsolee === cle ? ' actif' : ''}`}
            aria-pressed={perspectiveIsolee === cle}
            aria-label={`Isoler la perspective ${titre}`}
            title={
              perspectiveIsolee === cle
                ? 'Revenir à la carte complète'
                : 'Travailler sur cette seule perspective : le reste est masqué, la barre de construction n’en montre que les outils'
            }
            onClick={() => changerIsolement(perspectiveIsolee === cle ? null : cle)}
          >
            ◎
          </button>
        )}
        {oeil !== null && (
          <button
            type="button"
            className="calque-oeil"
            title={titreOeil('Afficher / masquer la perspective')}
            onClick={onOeil}
          >
            {oeil}
          </button>
        )}
      </div>
    )
  }

  const corps = (cle: string, contenu: ReactNode, vide: string) =>
    estOuvert(cle) ? (
      <div className="perspective-corps">{contenu || <p className="placeholder">{vide}</p>}</div>
    ) : null

  const rendrePerspectivePerso = (p: Perspective) => {
    const cle = `custom-${p.id}`
    const membres = p.element_ids
      .map((id) => elementsParId.get(id))
      .filter((e): e is ElementScenario => e != null)
    return (
      <div className="perspective" key={cle}>
        {enTete(
          cle,
          p.nom,
          membres.length,
          oeilGroupe(membres.map((e) => e.visible)),
          () => basculerEls(membres),
          {
          onSupprimer: () => setASupprimer(p),
          onRenommer: (nom: string) => {
            renommerPerspective.mutate({ perspectiveId: p.id, nom })
            enregistrer(
              commandeModif(
                'Renommage de perspective',
                (n: string) => api.renommerPerspective(p.id, n),
                p.nom,
                nom,
              ),
            )
          },
          },
        )}
        {corps(cle, membres.map(rangElement), 'Vide — ajoutez des éléments via un clic droit sur le canvas.')}
      </div>
    )
  }

  const vecteursPente = (
    <label className="calque-option">
      <input
        type="checkbox"
        checked={afficherVecteursPente}
        onChange={(e) => setAfficherVecteursPente(e.target.checked)}
      />
      Vecteurs de pente (générés depuis les courbes de niveau)
    </label>
  )

  const rendrePerspectiveTerritoire = ({ cle, titre, elements, vide }: PerspectiveTerritoire) => (
    <div className="perspective" key={cle}>
      {enTete(cle, titre, elements.length, oeilGroupe(elements.map((e) => e.visible)), () => basculerEls(elements), {
        isolable: cle !== 'autres',
      })}
      {corps(cle, elements.length > 0 && elements.map(rangElement), vide)}
      {estOuvert(cle) && cle === 'terrains' && onIntegrer && (
        <button type="button" className="action-perspective" onClick={onIntegrer}>
          Ajouter ou retirer des terrains…
        </button>
      )}
      {estOuvert(cle) && cle === KEYLINES && vecteursPente}
      {estOuvert(cle) && cle === SECTEURS && <OutilOmbres scenarioId={scenario.id} peutEditer={masquageEnregistre} />}
    </div>
  )

  // Œil maître : état et bascule globale de toutes les perspectives (= tous les
  // éléments, flux et annotations du scénario).
  const elementsMasquables = scenario.elements.filter((e) => !zonesSol.includes(e))
  const etatsVisibles = [
    ...elementsMasquables.map((e) => e.visible),
    ...scenario.flux.map((f) => f.visible),
    ...scenario.annotations.map((a) => a.visible),
  ]
  const basculerTout = () => {
    const afficher = !etatsVisibles.every(Boolean)
    appliquerVisibilite(afficher, elementsMasquables, scenario.flux, scenario.annotations)
    // Tout masquer masque aussi les sols ; ils ne reviennent qu'à la demande.
    if (!afficher) setAfficherSols(false)
  }

  return (
    <div className="calques">
      <div className="calques-entete">
        <h2>Perspectives</h2>
        {oeilGroupe(etatsVisibles) !== null && (
          <button
            type="button"
            className="calque-oeil"
            title={titreOeil('Afficher / masquer toutes les perspectives')}
            onClick={basculerTout}
          >
            {oeilGroupe(etatsVisibles)}
          </button>
        )}
      </div>
      {peutEditer && selectionIds.length >= 2 && (
        <button
          type="button"
          className="primaire"
          onClick={() => regrouper.mutate({ elementIds: selectionIds, nom: 'Groupe' })}
        >
          Regrouper en ELT ({selectionIds.length})
        </button>
      )}

      {perspectiveIsolee && (
        <p className="hint isolement" role="status">
          Une seule perspective est affichée.{' '}
          <button type="button" className="lien-reset" onClick={() => changerIsolement(null)}>
            Revenir à la carte complète
          </button>
        </p>
      )}

      <h3>Par défaut</h3>
      {territoire ? (
        perspectivesTerritoire(scenario, catalogue).map(rendrePerspectiveTerritoire)
      ) : (
        <>
          <div className="perspective">
            {enTete('guildes', 'Guildes', guildes.length, oeilGroupe(guildes.map((e) => e.visible)), () =>
              basculerEls(guildes),
            )}
            {corps('guildes', guildes.map(rangElement), 'Aucune guilde.')}
          </div>
          <div className="perspective">
            {enTete(
              'infrastructures',
              'Infrastructures',
              infrastructures.length,
              oeilGroupe(infrastructures.map((e) => e.visible)),
              () => basculerEls(infrastructures),
            )}
            {corps('infrastructures', infrastructures.map(rangElement), 'Aucune infrastructure.')}
          </div>
          <div className="perspective">
            {enTete('zones', 'Zones', toutesZones.length, oeilGroupe(toutesZones.map((e) => e.visible)), () =>
              basculerEls(toutesZones),
            )}
            {estOuvert('zones') && (
              <div className="perspective-corps">
                <div className="perspective sous">
                  {enTete(
                    'zones-perma',
                    'Permacoles',
                    zonesPermacoles.length,
                    oeilGroupe(zonesPermacoles.map((e) => e.visible)),
                    () => basculerEls(zonesPermacoles),
                    { niveau: 1 },
                  )}
                  {corps('zones-perma', zonesPermacoles.map(rangElement), 'Aucune zone permacole.')}
                </div>
                <div className="perspective sous">
                  {enTete(
                    'zones-fonc',
                    'Fonctionnelles',
                    zonesFonctionnelles.length,
                    oeilGroupe(zonesFonctionnelles.map((e) => e.visible)),
                    () => basculerEls(zonesFonctionnelles),
                    { niveau: 1 },
                  )}
                  {corps('zones-fonc', zonesFonctionnelles.map(rangElement), 'Aucune zone fonctionnelle.')}
                </div>
              </div>
            )}
          </div>
        </>
      )}
      {nbAssocies > 0 && (
        <div className="perspective">
          {enTete(
            'associes',
            territoire ? 'Interfaces des terrains' : 'Éléments du territoire',
            nbAssocies,
            afficherAssocies ? '●' : '○',
            basculerAssocies,
          )}
          {corps(
            'associes',
            null,
            territoire
              ? 'Sorties d’eau, haies et mares en bordure, lues dans le scénario de référence de chaque terrain.'
              : 'Ce que le territoire pose dans les limites du terrain, d’après son scénario de référence. Se modifie depuis le territoire.',
          )}
        </div>
      )}
      <div className="perspective">
        {enTete('sols', 'Sols du terrain', zonesSol.length, oeilGroupe(zonesSol.map(() => afficherSols)), () =>
          setAfficherSols(!afficherSols),
        )}
        {corps('sols', zonesSol.map(rangSol), 'Aucune zone de sol : le sol est celui de la fiche du terrain.')}
      </div>
      <div className="perspective">
        {enTete(
          ECHANGES,
          territoire ? 'Échanges' : 'Flux',
          scenario.flux.length,
          oeilGroupe(scenario.flux.map((f) => f.visible)),
          () => basculerFlux(scenario.flux),
          { isolable: territoire },
        )}
        {corps(ECHANGES, scenario.flux.map(rangFlux), 'Aucun flux.')}
      </div>
      <div className="perspective">
        {enTete(
          'annotations',
          'Annotations',
          scenario.annotations.length,
          oeilGroupe(scenario.annotations.map((a) => a.visible)),
          () => basculerAnnotations(scenario.annotations),
        )}
        {corps(
          'annotations',
          scenario.annotations.map(rangAnnotation),
          'Aucune annotation — clic droit sur un élément puis « Annoter ».',
        )}
      </div>

      {!territoire && (
        <div className="perspective">
          {enTete('topologie', 'Topologie', topologie.length, oeilGroupe(topologie.map((e) => e.visible)), () =>
            basculerEls(topologie),
          )}
          {estOuvert('topologie') && (
            <div className="perspective-corps">
              <div className="perspective sous">
                {enTete(
                  'topo-relief',
                  'Relief',
                  relief.length,
                  oeilGroupe(relief.map((e) => e.visible)),
                  () => basculerEls(relief),
                  { niveau: 1 },
                )}
                {corps('topo-relief', relief.map(rangElement), 'Aucun élément de relief.')}
              </div>
              <div className="perspective sous">
                {enTete(
                  'topo-hydro',
                  'Hydrographie',
                  hydrographie.length,
                  oeilGroupe(hydrographie.map((e) => e.visible)),
                  () => basculerEls(hydrographie),
                  { niveau: 1 },
                )}
                {corps('topo-hydro', hydrographie.map(rangElement), 'Aucun élément hydrographique.')}
              </div>
              {vecteursPente}
            </div>
          )}
        </div>
      )}

      <h3>Personnalisées</h3>
      {scenario.perspectives.map(rendrePerspectivePerso)}
      {scenario.perspectives.length === 0 && <p className="placeholder">Aucune perspective personnalisée.</p>}
      <form
        className="perspective-creer"
        onSubmit={(e) => {
          e.preventDefault()
          const nom = nouveauNom.trim()
          if (nom)
            creerPerspective.mutate(nom, {
              onSuccess: (creee) => {
                setNouveauNom('')
                enregistrer(
                  commandeCreation(
                    'Création de perspective',
                    () => api.supprimerPerspective(creee.id),
                    () => api.restaurerPerspective(scenario.id, creee),
                  ),
                )
              },
            })
        }}
      >
        <input
          value={nouveauNom}
          onChange={(e) => setNouveauNom(e.target.value)}
          placeholder="Nouvelle perspective…"
        />
        <button type="submit" disabled={!nouveauNom.trim() || creerPerspective.isPending}>
          Créer
        </button>
      </form>

      {aSupprimer && (
        <div className="modal-backdrop" onClick={() => setASupprimer(null)}>
          <div className="modal modal-confirm" onClick={(e) => e.stopPropagation()}>
            <h2>Supprimer la perspective</h2>
            <p>
              Supprimer la perspective « <strong>{aSupprimer.nom}</strong> » ? Les éléments qu'elle regroupe
              ne sont pas supprimés, seul le regroupement l'est.
            </p>
            <div className="modal-actions">
              <button type="button" onClick={() => setASupprimer(null)}>
                Annuler
              </button>
              <button
                type="button"
                className="danger"
                disabled={supprimerPerspective.isPending}
                onClick={() => {
                  const perspective = aSupprimer
                  supprimerPerspective.mutate(perspective.id, {
                    onSuccess: () => setASupprimer(null),
                  })
                  enregistrer(
                    commandeSuppression(
                      'Suppression de perspective',
                      () => api.restaurerPerspective(scenario.id, perspective),
                      () => api.supprimerPerspective(perspective.id),
                    ),
                  )
                }}
              >
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
