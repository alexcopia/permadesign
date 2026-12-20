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
import { useUIStore } from '../state/uiStore'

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
  peutMasquer = peutEditer,
  raisonMasquage,
}: {
  scenario: ScenarioDetail
  catalogue: Catalogue
  peutEditer?: boolean
  // Masquer / afficher (visibilité persistée) : il suffit de tenir le stylo,
  // quels que soient le palier de zoom, le moteur ou la vue géométrique.
  peutMasquer?: boolean
  raisonMasquage?: string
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
  const { data: typesFlux } = useTypesFlux()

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
    e.nom || typesParSlug.get(e.type_catalogue)?.libelle || e.type_catalogue
  const libelleFlux = (f: FluxScenario) =>
    f.type_flux_libre ||
    typesFlux?.find((t) => t.slug === f.type_flux_id)?.libelle ||
    f.type_flux_id ||
    'flux'
  const nomElement = (id: number) => {
    const e = elementsParId.get(id)
    return e?.nom || typesParSlug.get(e?.type_catalogue ?? '')?.libelle || `#${id}`
  }

  // Répartition dans les perspectives par défaut (logique partagée avec le rapport).
  const { guildes, infrastructures, zonesPermacoles, zonesFonctionnelles, topologie, relief, hydrographie } =
    analysePerspectives(scenario, catalogue)
  const toutesZones = [...zonesPermacoles, ...zonesFonctionnelles]

  // Bouton œil désactivé : on dit pourquoi plutôt que d'ignorer le clic.
  const titreOeil = (action: string) =>
    peutMasquer ? action : (raisonMasquage ?? 'Masquage impossible en lecture seule')

  const basculerEls = (els: ElementScenario[]) => {
    if (!peutMasquer) return
    const cible = !els.every((e) => e.visible)
    for (const e of els) {
      if (e.visible !== cible) modifier.mutate({ elementId: e.id, data: { visible: cible } })
    }
  }
  const basculerFlux = (fs: FluxScenario[]) => {
    if (!peutMasquer) return
    const cible = !fs.every((f) => f.visible)
    for (const f of fs) {
      if (f.visible !== cible) modifierFlux.mutate({ fluxId: f.id, data: { visible: cible } })
    }
  }
  const basculerAnnotations = (as: Annotation[]) => {
    if (!peutMasquer) return
    const cible = !as.every((a) => a.visible)
    for (const a of as) {
      if (a.visible !== cible)
        modifierAnnotation.mutate({ annotationId: a.id, data: { visible: cible } })
    }
  }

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
        disabled={!peutMasquer}
        title={titreOeil(e.visible ? 'Masquer' : 'Afficher')}
        onClick={() =>
          peutMasquer && modifier.mutate({ elementId: e.id, data: { visible: !e.visible } })
        }
      >
        {e.visible ? '●' : '○'}
      </button>
      <button type="button" className="calque-nom" onClick={() => selectionnerElement(e.id)}>
        {libelleType(e)}
        {e.categorie_erp === 'ELT' && ' (ELT)'}
        {e.terrain_id != null && ' (préexistant)'}
      </button>
    </div>
  )

  const rangFlux = (f: FluxScenario) => (
    <div key={`f${f.id}`} className={`calque-ligne${selectionFluxId === f.id ? ' actif' : ''}`}>
      <button
        type="button"
        className="calque-oeil"
        disabled={!peutMasquer}
        title={titreOeil(f.visible ? 'Masquer' : 'Afficher')}
        onClick={() =>
          peutMasquer && modifierFlux.mutate({ fluxId: f.id, data: { visible: !f.visible } })
        }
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
        disabled={!peutMasquer}
        title={titreOeil(a.visible ? 'Masquer' : 'Afficher')}
        onClick={() =>
          peutMasquer &&
          modifierAnnotation.mutate({ annotationId: a.id, data: { visible: !a.visible } })
        }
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
        {oeil !== null && (
          <button
            type="button"
            className="calque-oeil"
            disabled={!peutMasquer}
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
        {enTete(cle, p.nom, membres.length, oeilGroupe(membres.map((e) => e.visible)), () =>
          basculerEls(membres), {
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
        })}
        {corps(
          cle,
          membres.map(rangElement),
          'Vide — ajoutez des éléments via un clic droit sur le canvas.',
        )}
      </div>
    )
  }

  // Œil maître : état et bascule globale de toutes les perspectives (= tous les
  // éléments, flux et annotations du scénario).
  const etatsVisibles = [
    ...scenario.elements.map((e) => e.visible),
    ...scenario.flux.map((f) => f.visible),
    ...scenario.annotations.map((a) => a.visible),
  ]
  const basculerTout = () => {
    if (!peutMasquer) return
    const cible = !etatsVisibles.every(Boolean)
    for (const e of scenario.elements)
      if (e.visible !== cible) modifier.mutate({ elementId: e.id, data: { visible: cible } })
    for (const f of scenario.flux)
      if (f.visible !== cible) modifierFlux.mutate({ fluxId: f.id, data: { visible: cible } })
    for (const a of scenario.annotations)
      if (a.visible !== cible)
        modifierAnnotation.mutate({ annotationId: a.id, data: { visible: cible } })
  }

  return (
    <div className="calques">
      <div className="calques-entete">
        <h2>Perspectives</h2>
        {oeilGroupe(etatsVisibles) !== null && (
          <button
            type="button"
            className="calque-oeil"
            disabled={!peutMasquer}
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

      <h3>Par défaut</h3>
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
      <div className="perspective">
        {enTete('flux', 'Flux', scenario.flux.length, oeilGroupe(scenario.flux.map((f) => f.visible)), () =>
          basculerFlux(scenario.flux),
        )}
        {corps('flux', scenario.flux.map(rangFlux), 'Aucun flux.')}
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

      <div className="perspective">
        {enTete(
          'topologie',
          'Topologie',
          topologie.length,
          oeilGroupe(topologie.map((e) => e.visible)),
          () => basculerEls(topologie),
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
            <label className="calque-option">
              <input
                type="checkbox"
                checked={afficherVecteursPente}
                onChange={(e) => setAfficherVecteursPente(e.target.checked)}
              />
              Vecteurs de pente (générés depuis les courbes de niveau)
            </label>
          </div>
        )}
      </div>

      <h3>Personnalisées</h3>
      {scenario.perspectives.map(rendrePerspectivePerso)}
      {scenario.perspectives.length === 0 && (
        <p className="placeholder">Aucune perspective personnalisée.</p>
      )}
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
              Supprimer la perspective « <strong>{aSupprimer.nom}</strong> » ? Les éléments qu'elle
              regroupe ne sont pas supprimés, seul le regroupement l'est.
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
