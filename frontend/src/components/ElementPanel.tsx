import { type ReactNode, useEffect, useState } from 'react'

import {
  api,
  type Catalogue,
  type CategorieErp,
  type ElementScenario,
  type ElementUpdate,
  type Geometrie,
  type ScenarioDetail,
} from '../api/client'
import {
  useGuildesModeles,
  useModifierElement,
  useTerrain,
} from '../api/hooks'
import { formatterMesure, mesureGeometrie, translater } from '../canvas/geometrieUtils'
import { iconeDuType } from '../canvas/iconRegistry'
import { texture as definitionTexture } from '../canvas/textures/textures'
import { commandeModif, useHistoriqueStore } from '../state/historique'
import { useRetracerBaissieres } from '../state/generationBaissieres'
import { useSaisieEnCours } from '../state/saisiesEnCours'
import { useSupprimerElements } from '../state/suppressionElements'
import { useUIStore } from '../state/uiStore'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BAISSIERE, nomAffiche, REGLAGES_TRACE, ZONE_BAISSIERES } from '../utils/baissieres'
import { connecteurs } from '../utils/echanges'
import { ZONE_SOL } from '../utils/sols'
import { estContexte, estTerritoire, posableA, TERRAIN_INTEGRE } from '../utils/territoire'
import { Aide } from './Aide'
import { BoutonCommentairesElement, CommentairesElement } from './Commentaires'
import { ChampConnecteurs } from './ChampConnecteurs'
import { FicheBaissiere, FicheZoneBaissieres } from './FicheBaissiere'
import { EnteteTerrainIntegre, FicheAssocie } from './FicheTerritoire'
import { HydrauliqueDeBaissiere, HydrauliqueDeZone } from './HydrauliqueBaissieres'
import { RessourcesLiees } from './RessourcesLiees'
import { TextureModal } from './TextureModal'
import { VignetteType } from './VignetteType'

const formaterM3 = (v: number) => `${v.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} m³`

const CATEGORIES_ERP: CategorieErp[] = ['GLD', 'WRK', 'CMP', 'ELT', 'GNR']

const LIBELLES_ERP: Record<CategorieErp, string> = {
  GNR: 'Générique (GNR)',
  GLD: 'Guilde (GLD)',
  WRK: 'Ouvrage (WRK)',
  CMP: 'Préexistant (CMP)',
  ELT: 'Composite (ELT)',
}

interface ChampAttribut {
  cle: string
  libelle?: string
  type: 'texte' | 'nombre' | 'booleen' | 'liste' | 'reference' | 'connecteurs'
  unite?: string
  choix?: string[]
  // Ce que recouvre chaque choix, en infobulle sur sa ligne.
  aides_choix?: Record<string, string>
  referentiel?: string
  min?: number
  max?: number
  decimales?: number
  pas_dynamique?: boolean
  // Précision donnée en infobulle, au survol du champ.
  aide?: string
  // Tenu par le serveur : ni affiché, ni saisi.
  masque?: boolean
  // Section de la fiche où le champ est rangé, au lieu des attributs.
  groupe?: 'hydraulique'
}

// Arrondi à `decimales` puis bornage à [min, max] du schéma — miroir de la
// normalisation serveur (ex. numéro de zone permacole ∈ [0, 6], 2 décimales).
function normaliserNombreChamp(valeur: number, champ: ChampAttribut): number {
  let resultat = valeur
  if (champ.decimales != null) {
    const facteur = 10 ** champ.decimales
    resultat = Math.round(resultat * facteur) / facteur
  }
  if (champ.min != null) resultat = Math.max(champ.min, resultat)
  if (champ.max != null) resultat = Math.min(champ.max, resultat)
  return resultat
}

// Pas des flèches. En mode dynamique : 0,5 quand la valeur courante est ronde
// (multiple de 0,05 — entiers, demis, .05/.10…), 0,01 sinon (précision fine).
function pasChamp(valeur: number | null, champ: ChampAttribut): number | string {
  if (champ.pas_dynamique) {
    if (valeur == null) return 0.5
    return Math.round(valeur * 100) % 5 === 0 ? 0.5 : 0.01
  }
  return champ.decimales != null ? 10 ** -champ.decimales : 'any'
}

// Champ numérique dont le pas des flèches suit la valeur en temps réel (via
// onInput), et qui borne/arrondit la valeur à la validation (miroir serveur).
function ChampNombre({
  champ,
  valeur,
  onCommit,
  placeholder,
  desactive,
}: {
  desactive: boolean
  champ: ChampAttribut
  valeur: number | null
  placeholder?: string
  onCommit: (valeur: number | null) => void
}) {
  // Suit la valeur saisie/steppée uniquement pour recalculer le pas ; l'input
  // reste non contrôlé (defaultValue) pour ne pas gêner la frappe.
  const [valeurPas, setValeurPas] = useState<number | null>(valeur)
  useEffect(() => setValeurPas(valeur), [valeur])

  return (
    <input
      // Re-monté quand la valeur stockée change (ex. après bornage serveur).
      key={`${champ.cle}-${valeur == null ? '' : String(valeur)}`}
      type="number"
      disabled={desactive}
      step={pasChamp(valeurPas, champ)}
      min={champ.min}
      max={champ.max}
      placeholder={placeholder}
      aria-description={champ.aide}
      defaultValue={valeur == null ? '' : String(valeur)}
      onInput={(e) => {
        const v = e.currentTarget.value
        setValeurPas(v === '' ? null : Number(v))
      }}
      // Entrée valide comme la perte de focus : on déclenche le blur, qui borne
      // et enregistre la valeur.
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
      }}
      onBlur={(e) => {
        const brut = e.currentTarget.value
        if (brut === '') {
          if (valeur != null) onCommit(null)
          return
        }
        const n = Number(brut)
        if (!Number.isFinite(n)) return
        const norm = normaliserNombreChamp(n, champ)
        e.currentTarget.value = String(norm)
        setValeurPas(norm)
        if (norm !== valeur) onCommit(norm)
      }}
    />
  )
}

// Champ grisé pendant que le serveur recalcule d'après sa nouvelle valeur.
function EnCalcul({ actif, children }: { actif: boolean; children: ReactNode }) {
  return (
    <span className={`champ-calcul${actif ? ' actif' : ''}`}>
      {children}
      {actif && (
        <span className="mention-calcul" role="status">
          en cours de calcul…
        </span>
      )}
    </span>
  )
}

export function ElementPanel({
  scenario,
  catalogue,
  peutEditer,
  messageEdition,
}: {
  scenario: ScenarioDetail
  catalogue: Catalogue
  // Tient le stylo : seule condition pour modifier les champs (le zoom et la vue
  // ne limitent que l'édition à la souris, sur le plan).
  peutEditer: boolean
  // Ce qui limite l'édition et comment y remédier (utils/messageEdition.ts).
  messageEdition: string | null
}) {
  const selectionIds = useUIStore((s) => s.selectionIds)
  const element =
    selectionIds.length === 1
      ? (scenario.elements.find((e) => e.id === selectionIds[0]) ?? null)
      : null
  // Panneau des commentaires ouvert pour cet élément (il remplace la fiche ;
  // le fermer y revient). Changer de sélection revient à la fiche.
  const [commentairesDe, setCommentairesDe] = useState<number | null>(null)
  const idSelection = element?.id
  useEffect(() => setCommentairesDe(null), [idSelection])

  if (selectionIds.length > 1) {
    return (
      <div>
        <h2>Sélection multiple</h2>
        <p>{selectionIds.length} éléments sélectionnés.</p>
        <p className="hint">Regroupez-les en ELT depuis le panneau Calques, ou Suppr pour supprimer.</p>
      </div>
    )
  }
  if (!element) {
    return (
      <div className="fiche-vide">
        <h2>Élément</h2>
        <p className="placeholder">Aucun élément sélectionné.</p>
        <p className="hint">
          Cliquez un élément sur la carte, ou choisissez une tuile dans la barre de construction pour bâtir.
        </p>
      </div>
    )
  }
  if (element.provenance) return <FicheAssocie scenario={scenario} catalogue={catalogue} element={element} />
  const commentable = scenario.version_consultee == null
  if (commentable && commentairesDe === element.id) {
    return <CommentairesElement scenario={scenario} element={element} onFermer={() => setCommentairesDe(null)} />
  }
  return (
    <DetailElement
      key={element.id}
      scenario={scenario}
      catalogue={catalogue}
      element={element}
      peutEditer={peutEditer}
      messageEdition={messageEdition}
      onOuvrirCommentaires={commentable ? () => setCommentairesDe(element.id) : null}
    />
  )
}

function DetailElement({
  scenario,
  catalogue,
  element: elementServeur,
  peutEditer,
  messageEdition,
  onOuvrirCommentaires,
}: {
  scenario: ScenarioDetail
  catalogue: Catalogue
  peutEditer: boolean
  messageEdition: string | null
  element: ElementScenario
  // Nul en consultation d'une version (les commentaires visent le scénario vivant).
  onOuvrirCommentaires: (() => void) | null
}) {
  const setSelection = useUIStore((s) => s.setSelection)
  const unites = useUIStore((s) => s.unites)
  // Valeurs saisies d'abord, tant que le serveur calcule.
  const { element, toute: enRetrace, enCalcul } = useSaisieEnCours(elementServeur)
  const modifier = useModifierElement(scenario.id)
  const supprimer = useSupprimerElements(scenario)
  const enregistrer = useHistoriqueStore((s) => s.enregistrer)
  const { data: terrain } = useTerrain(scenario.terrain_id)

  // Applique une modification et l'enregistre pour l'annulation. En lecture
  // seule (viewer / sans verrou), toute mutation est neutralisée côté client
  // (le serveur la refuse également).
  const modifierHist = (avant: ElementUpdate, apres: ElementUpdate, label: string) => {
    if (!peutEditer) return
    modifier.mutate({ elementId: element.id, data: apres })
    enregistrer(commandeModif(label, (d) => api.modifierElement(element.id, d), avant, apres))
  }

  const queryClient = useQueryClient()

  const type = catalogue.types.find((t) => t.slug === element.type_catalogue)
  const estZoneBaissieres = element.type_catalogue === ZONE_BAISSIERES
  const champsSaisis = ((type?.schema_attributs ?? []) as unknown as ChampAttribut[]).filter((c) => !c.masque)
  // Le catalogue ne porte l'aide des coefficients de Montana que sur le dernier : elle vaut pour les quatre.
  const aideMontana = champsSaisis.find((c) => c.cle === 'montana_b100')?.aide
  const hypotheses = champsSaisis
    .filter((c) => c.groupe === 'hydraulique')
    .map((c) => (c.cle.startsWith('montana_') ? { ...c, aide: aideMontana } : c))
  const schema = champsSaisis.filter(
    // L'espacement ne règle que les baissières parallèles, sans relief à suivre.
    (c) => c.groupe == null && !(c.cle === 'espacement_m' && element.attributs?.denivele_m != null),
  )
  const retracer = useRetracerBaissieres(scenario)
  const estPreexistant = element.terrain_id != null
  // Zone : repère, toujours GNR. Sa catégorie ERP n'apprend rien, on la tait.
  const estZone = type?.est_zone != null
  const estSol = element.type_catalogue === ZONE_SOL
  const terrainIntegre = element.type_catalogue === TERRAIN_INTEGRE
  const territoire = estTerritoire(terrain)

  const [nom, setNom] = useState(element.nom ?? '')
  const [description, setDescription] = useState(element.description ?? '')
  const attributs: Record<string, unknown> = element.attributs ?? {}
  // Chacun pour soi : une relecture n'efface pas ce qu'on tape dans l'autre.
  useEffect(() => setNom(element.nom ?? ''), [element.nom])
  useEffect(() => setDescription(element.description ?? ''), [element.description])

  // --- Apparence (surfaces) : couleur propre + textures vectorielles ---
  const demandeTexture = useUIStore((s) => s.demandeTexture)
  const setDemandeTexture = useUIStore((s) => s.setDemandeTexture)
  const [texModal, setTexModal] = useState<null | 'primaire' | 'secondaire'>(null)
  // La couleur d'une zone de sol dit sa texture ; celle d'une zone de contexte, sa nature.
  const estSurface =
    !estSol &&
    !estContexte(type) &&
    (element.geometrie.type === 'polygone' ||
      element.geometrie.type === 'cercle' ||
      element.geometrie.type === 'ellipse')
  const couleurType = `#${iconeDuType(type).couleur.toString(16).padStart(6, '0')}`
  const couleurEffective = element.couleur ?? couleurType
  useEffect(() => {
    if (!demandeTexture) return
    if (estSurface) setTexModal('primaire')
    setDemandeTexture(false)
  }, [demandeTexture, estSurface, setDemandeTexture])

  const majApparence = (patch: ElementUpdate) => {
    const avant: ElementUpdate = {}
    for (const cle of Object.keys(patch)) {
      ;(avant as Record<string, unknown>)[cle] = (element as unknown as Record<string, unknown>)[cle] ?? null
    }
    modifierHist(avant, patch, 'Apparence')
  }

  const zoneNumero = (() => {
    const zone = scenario.elements.find((e) => e.id === element.zone_permacole_id)
    const n = zone?.attributs?.numero_zone
    return n != null ? Number(n) : null
  })()
  const { data: guildesModeles } = useGuildesModeles(zoneNumero)

  const { data: ecart } = useQuery({
    queryKey: ['elements', element.id, 'ecart', element.derniere_capture?.id],
    queryFn: () => api.obtenirEcart(element.id),
    enabled: Boolean(element.derniere_capture),
  })

  const mesure = mesureGeometrie(element.geometrie)
  const tailleCellule = terrain?.taille_cellule_m ?? 0.4

  const enregistrerAttributs = (nouveaux: Record<string, unknown>) => {
    if (estZoneBaissieres && peutEditer && REGLAGES_TRACE.some((c) => (nouveaux[c] ?? null) !== (attributs[c] ?? null))) {
      retracer.mutate({ zone: element, reglages: nouveaux })
      return
    }
    modifierHist({ attributs }, { attributs: nouveaux }, 'Modification d’attribut')
  }

  const simulerCapture = async () => {
    // Mock d'une capture PermaGuild : géométrie décalée de l'imprécision GPS.
    const bruit = () => (Math.random() - 0.5) * 1.6
    const capture = translater(element.geometrie, bruit(), bruit()) as Geometrie
    await api.ajouterCapture(element.id, capture)
    queryClient.invalidateQueries({ queryKey: ['scenarios', scenario.id] })
  }

  // `vide` : ce qui vaut quand le champ n'est pas rempli.
  const rendreChamp = (champ: ChampAttribut, vide?: string) => {
    const valeur = attributs[champ.cle]
    const libelle = champ.libelle ?? champ.cle
    const grise = enCalcul(`attributs.${champ.cle}`)
    if (champ.type === 'connecteurs') {
      return (
        <ChampConnecteurs
          key={champ.cle}
          valeur={connecteurs(element)}
          onChange={(c) => enregistrerAttributs({ ...attributs, [champ.cle]: c })}
        />
      )
    }
    if (champ.type === 'booleen') {
      return (
        <label key={champ.cle} className="champ-booleen">
          <input
            type="checkbox"
            checked={Boolean(valeur)}
            disabled={grise}
            onChange={(e) => enregistrerAttributs({ ...attributs, [champ.cle]: e.target.checked })}
          />{' '}
          {libelle}
          {grise && <span className="hint"> en cours de calcul…</span>}
        </label>
      )
    }
    if (champ.type === 'liste') {
      return (
        <label key={champ.cle} title={champ.aide}>
          {libelle}
          {champ.aide && <Aide texte={champ.aide} />}
          <EnCalcul actif={grise}>
            <select
              value={String(valeur ?? '')}
              disabled={grise}
              title={champ.aides_choix?.[String(valeur ?? '')]}
              aria-description={champ.aides_choix?.[String(valeur ?? '')] ?? champ.aide}
              onChange={(e) =>
                enregistrerAttributs({ ...attributs, [champ.cle]: e.target.value || null })
              }
            >
              <option value="">{vide ?? '—'}</option>
              {(champ.choix ?? []).map((c) => (
                <option key={c} value={c} title={champ.aides_choix?.[c]}>
                  {c}
                </option>
              ))}
            </select>
          </EnCalcul>
        </label>
      )
    }
    if (champ.type === 'reference' && champ.referentiel === 'guildes') {
      return (
        <label key={champ.cle}>
          {libelle}
          {zoneNumero != null && guildesModeles?.some((g) => g.zones_compatibles.length > 0) && (
            <span className="hint"> (compatibles zone {zoneNumero})</span>
          )}
          <EnCalcul actif={grise}>
            <select
              value={String(valeur ?? '')}
              disabled={grise}
              onChange={(e) =>
                enregistrerAttributs({
                  ...attributs,
                  [champ.cle]: guildesModeles?.find((g) => String(g.id) === e.target.value)?.id ?? null,
                })
              }
            >
              <option value="">—</option>
              {(guildesModeles ?? []).map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                  {g.categorie && ` (${g.categorie})`}
                </option>
              ))}
            </select>
          </EnCalcul>
        </label>
      )
    }
    if (champ.type === 'nombre') {
      return (
        <label key={champ.cle} title={champ.aide}>
          {libelle}
          {champ.unite ? ` (${champ.unite})` : ''}
          {champ.aide && <Aide texte={champ.aide} />}
          <EnCalcul actif={grise}>
            <ChampNombre
              champ={champ}
              desactive={grise}
              valeur={typeof valeur === 'number' ? valeur : null}
              placeholder={vide}
              onCommit={(v) => enregistrerAttributs({ ...attributs, [champ.cle]: v })}
            />
          </EnCalcul>
        </label>
      )
    }
    return (
      <label key={champ.cle}>
        {libelle}
        <EnCalcul actif={grise}>
          <input
            key={`${champ.cle}-${valeur == null ? '' : String(valeur)}`}
            type="text"
            disabled={grise}
            defaultValue={valeur == null ? '' : String(valeur)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            onBlur={(e) => {
              const converti = e.target.value || null
              if (converti !== (valeur ?? null)) {
                enregistrerAttributs({ ...attributs, [champ.cle]: converti })
              }
            }}
          />
        </EnCalcul>
      </label>
    )
  }

  return (
    <div>
      {/* Portrait de l'élément, façon fiche d'unité. */}
      {terrainIntegre ? (
        <EnteteTerrainIntegre scenario={scenario} catalogue={catalogue} element={element} />
      ) : (
      <div className="fiche-portrait">
        <VignetteType type={type} taille={72} />
        <div className="fiche-identite">
          <span className="fiche-type">{type?.libelle ?? element.type_catalogue}</span>
          <strong className="fiche-nom">{nomAffiche(element, type?.libelle)}</strong>
          <span className="fiche-badges">
            {!estZone && (
              <span className="badge-erp" title={LIBELLES_ERP[element.categorie_erp]}>
                {element.categorie_erp}
              </span>
            )}
            <span>{element.primitive_geometrique}</span>
            {estSol ? (
              <span title="Donnée du terrain, commune à tous ses scénarios">terrain</span>
            ) : (
              estPreexistant && <span title="Préexistant (Terrain)">préexistant</span>
            )}
          </span>
        </div>
      </div>
      )}
      {messageEdition && (
        <p className={`hint${peutEditer ? '' : ' lecture-seule'}`}>{messageEdition}</p>
      )}
      {mesure && !terrainIntegre && (
        <p>
          {mesure.type === 'aire' ? 'Surface' : 'Longueur'} :{' '}
          <strong>
            {formatterMesureAvecUnites(mesure.valeur, mesure.type, tailleCellule, unites)}
          </strong>
        </p>
      )}
      <FicheBaissiere scenario={scenario} element={element} />
      {/* Le tracé en place, pas celui qui se calcule. */}
      {estZoneBaissieres && <FicheZoneBaissieres scenario={scenario} zone={elementServeur} peutEditer={peutEditer} />}
      {!estSol && !territoire && (
        <p className="hint">
          Zone permacole : {zoneNumero != null ? `Z${zoneNumero.toLocaleString('fr-FR')}` : '—'}
          {element.zones_fonctionnelles_ids.length > 0 &&
            ` · ${element.zones_fonctionnelles_ids.length} zone(s) fonctionnelle(s)`}
        </p>
      )}
      {element.source_externe && (
        <p className="hint" title="Objet lié dans le système source : un réimport de cette source met à jour cet élément">
          Lié à « {element.source_externe} » :{' '}
          {element.id_source_externe}
          {element.coords_gps_source?.[0] && (
            <>
              {' '}
              · GPS {element.coords_gps_source[0][0].toFixed(6)}, {element.coords_gps_source[0][1].toFixed(6)}
              {element.coords_gps_source[0].length > 2 && ` · alt. ${element.coords_gps_source[0][2].toFixed(2)} m`}
            </>
          )}
        </p>
      )}
      {element.modele_terrain && (
        <p className="hint" title="Modelé du terrain : volumes en place (compactés), calculés sur le relief réel">
          Modelé : déblai {formaterM3(element.modele_terrain.deblai_m3)} · remblai{' '}
          {formaterM3(element.modele_terrain.remblai_m3)}
          {element.modele_terrain.cote_cible_m != null &&
            ` · plateforme à ${element.modele_terrain.cote_cible_m.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} m`}
        </p>
      )}
      {element.reference_externe && (
        <p
          className="hint"
          title="Identité de l’objet dans l’écosystème (ERP, PermaGuild) : export et synchronisation des relevés"
        >
          Réf. ERP : {element.reference_externe}
          {!element.source_externe && element.coords_gps_source?.[0] && (
            <>
              {' '}
              · GPS {element.coords_gps_source[0][0].toFixed(6)}, {element.coords_gps_source[0][1].toFixed(6)}
              {element.coords_gps_source[0].length > 2 && ` · alt. ${element.coords_gps_source[0][2].toFixed(2)} m`}
            </>
          )}
        </p>
      )}

      {/* En lecture, tous les champs de conception sont désactivés (le serveur
          refuserait de toute façon) ; les annotations restent ouvertes. */}
      {enRetrace && (
        <p className="hint" role="status">
          Baissières en cours de calcul : les champs seront modifiables ensuite.
        </p>
      )}
      <fieldset className={`fieldset-edition${enRetrace ? ' en-calcul' : ''}`} disabled={!peutEditer || enRetrace}>
        {!terrainIntegre && (
        <label>
          Nom
          <input
            value={nom}
            placeholder="(sans nom)"
            onChange={(e) => setNom(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            onBlur={() =>
              nom !== (element.nom ?? '') &&
              modifierHist({ nom: element.nom ?? '' }, { nom }, 'Renommage')
            }
          />
        </label>
        )}
        <label>
          Description
          <textarea
            value={description}
            rows={2}
            onChange={(e) => setDescription(e.target.value)}
            onBlur={() =>
              description !== (element.description ?? '') &&
              modifierHist(
                { description: element.description ?? '' },
                { description },
                'Description',
              )
            }
          />
        </label>
        {/* Un élément libre peut être typé (une fois) ; les éléments déjà en place
            ne sont pas retypés — Ctrl+Z permet de revenir en arrière. */}
        {element.type_catalogue === 'element_libre' && (
          <label>
            Définir le type
            <select
              value={element.type_catalogue}
              onChange={(e) =>
                e.target.value !== 'element_libre' &&
                modifierHist(
                  { type_catalogue: 'element_libre' },
                  { type_catalogue: e.target.value },
                  'Définition du type',
                )
              }
            >
              {catalogue.types
                .filter(
                  (t) =>
                    t.slug === 'element_libre' ||
                    (!t.masque_toolbar &&
                      t.slug !== ZONE_SOL &&
                      posableA(t, terrain?.echelle ?? 'terrain') && t.primitives.includes(element.primitive_geometrique)),
                )
                .map((t) => (
                  <option key={t.slug} value={t.slug}>
                    {t.libelle}
                  </option>
                ))}
            </select>
            <span className="hint">Une fois typé, l'élément n'est plus retypable (Ctrl+Z pour annuler).</span>
          </label>
        )}
        {!estZone && (
          <label>
            Catégorie ERP
            <select
              value={element.categorie_erp}
              onChange={(e) =>
                modifierHist(
                  { categorie_erp: element.categorie_erp },
                  { categorie_erp: e.target.value as CategorieErp },
                  'Catégorie ERP',
                )
              }
            >
              {CATEGORIES_ERP.map((c) => (
                <option key={c} value={c}>
                  {LIBELLES_ERP[c]}
                  {c === type?.categorie_erp_defaut ? ' — défaut' : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        {!estZone && !territoire && <EvaluationRegroupement element={element} elements={scenario.elements} />}

        {schema.length > 0 && (
          <>
            <h3>{terrainIntegre ? 'Ressources échangeables' : 'Attributs'}</h3>
            {schema.map((c) => rendreChamp(c))}
          </>
        )}

        {!estSol && !terrainIntegre && element.geometrie.type === 'polygone' && (
          <ArrondiAngles scenario={scenario} element={element} />
        )}
        <PartiesSoustraites scenario={scenario} element={element} />
        {element.geometrie.type === 'ligne' && (
          <label className="champ-booleen">
            <input
              type="checkbox"
              checked={element.geometrie.mode === 'courbe'}
              onChange={(e) =>
                modifierHist(
                  { geometrie: element.geometrie },
                  {
                    geometrie: {
                      ...element.geometrie,
                      mode: e.target.checked ? 'courbe' : 'angulaire',
                    } as Geometrie,
                  },
                  'Mode de ligne',
                )
              }
            />{' '}
            Ligne en mode courbe
          </label>
        )}

        {estSurface && (
          <>
            <h3>Apparence</h3>
            <label className="champ-couleur">
              Couleur
              <input
                type="color"
                value={couleurEffective}
                onChange={(e) => majApparence({ couleur: e.target.value })}
              />
              {element.couleur && (
                <button
                  type="button"
                  className="lien-reset"
                  onClick={() => majApparence({ couleur: null })}
                  title="Revenir à la couleur du type"
                >
                  réinitialiser
                </button>
              )}
            </label>

            <div className="apparence-texture">
              <span className="apparence-libelle">Texture</span>
              <button type="button" onClick={() => setTexModal('primaire')}>
                {element.texture ? (definitionTexture(element.texture)?.nom ?? 'Texture') : 'Choisir…'}
              </button>
              {element.texture && (
                <button
                  type="button"
                  className="lien-reset"
                  onClick={() => majApparence({ texture: null })}
                >
                  retirer
                </button>
              )}
            </div>

            <div className="apparence-texture">
              <span className="apparence-libelle">Texture secondaire</span>
              <button type="button" onClick={() => setTexModal('secondaire')}>
                {element.texture_secondaire
                  ? (definitionTexture(element.texture_secondaire)?.nom ?? 'Texture')
                  : 'Choisir…'}
              </button>
              {element.texture_secondaire && (
                <>
                  <input
                    type="color"
                    value={element.couleur_secondaire ?? '#c0392b'}
                    onChange={(e) => majApparence({ couleur_secondaire: e.target.value })}
                    title="Couleur de la texture secondaire"
                  />
                  <button
                    type="button"
                    className="lien-reset"
                    onClick={() => majApparence({ texture_secondaire: null })}
                  >
                    retirer
                  </button>
                </>
              )}
            </div>
          </>
        )}

        {texModal && (
          <TextureModal
            titre={texModal === 'primaire' ? 'Choisir une texture' : 'Texture secondaire'}
            valeur={texModal === 'primaire' ? element.texture ?? null : element.texture_secondaire ?? null}
            couleurApercu={texModal === 'primaire' ? couleurEffective : (element.couleur_secondaire ?? '#c0392b')}
            onChoisir={(slug) =>
              texModal === 'primaire'
                ? majApparence({ texture: slug })
                : majApparence({
                    texture_secondaire: slug,
                    couleur_secondaire: slug ? (element.couleur_secondaire ?? '#c0392b') : null,
                  })
            }
            onFermer={() => setTexModal(null)}
          />
        )}

        {type?.cultivable && <SectionRendement scenario={scenario} element={element} />}
      </fieldset>

      {element.type_catalogue === BAISSIERE && (
        <HydrauliqueDeBaissiere
          scenario={scenario}
          element={element}
          champs={(retenu) => (
            <fieldset className={`fieldset-edition${enRetrace ? ' en-calcul' : ''}`} disabled={!peutEditer || enRetrace}>
              {hypotheses.map((c) => rendreChamp(c, retenu(c.cle)))}
            </fieldset>
          )}
        />
      )}
      {estZoneBaissieres && (
        <HydrauliqueDeZone
          scenario={scenario}
          zone={element}
          champs={
            <fieldset className={`fieldset-edition${enRetrace ? ' en-calcul' : ''}`} disabled={!peutEditer || enRetrace}>
              {hypotheses.map((c) => rendreChamp(c, 'Automatique'))}
            </fieldset>
          }
        />
      )}

      {!terrainIntegre && <RessourcesLiees scenario={scenario} element={element} />}

      {!estSol && !territoire && (
        <>
          <h3>Capture terrain</h3>
          {element.derniere_capture ? (
            <div className="hint">
              <p>
                Dernière capture : {new Date(element.derniere_capture.timestamp).toLocaleDateString('fr-FR')}{' '}
                ({element.derniere_capture.source})
              </p>
              {ecart && (
                <p>
                  Écart : déplacement{' '}
                  {ecart.deplacement_m != null ? `${ecart.deplacement_m.toFixed(2)} m` : '—'}
                  {ecart.taux_recouvrement != null &&
                    ` · recouvrement ${(ecart.taux_recouvrement * 100).toFixed(0)} %`}
                  {ecart.variation_aire != null &&
                    ` · Δaire ${(ecart.variation_aire * tailleCellule ** 2).toFixed(2)} m²`}
                </p>
              )}
            </div>
          ) : (
            <p className="hint">Aucune capture (positionnement d'esquisse seul).</p>
          )}
          <button type="button" onClick={simulerCapture}>
            Simuler une capture terrain (mock PermaGuild)
          </button>
        </>
      )}

      {peutEditer && (
        <>
          <h3>Actions</h3>
          <button
            type="button"
            className="danger"
            title={terrainIntegre ? 'Le terrain n’est pas supprimé : il n’apparaît plus sur cette carte' : undefined}
            onClick={() => {
              supprimer.mutate([element.id])
              setSelection([])
            }}
          >
            {terrainIntegre ? 'Retirer du territoire' : 'Supprimer'}
          </button>
        </>
      )}

      {/* Commentaires des lecteurs aux designers : tout en bas de la fiche. */}
      {onOuvrirCommentaires && (
        <BoutonCommentairesElement scenario={scenario} element={element} onOuvrir={onOuvrirCommentaires} />
      )}
    </div>
  )
}

// Parties soustraites d'une zone (une autre y est imbriquée) : elles le restent si
// celle-ci est déplacée ou supprimée, on les restitue ici.
function PartiesSoustraites({ scenario, element }: { scenario: ScenarioDetail; element: ElementScenario }) {
  const modifier = useModifierElement(scenario.id)
  const enregistrerHist = useHistoriqueStore((s) => s.enregistrer)
  const avant = element.geometrie
  if (avant.type !== 'polygone' || !avant.trous?.length) return null
  const nb = avant.trous.length
  const restituer = () => {
    const apres = { ...avant, trous: null }
    modifier.mutate({ elementId: element.id, data: { geometrie: apres } })
    enregistrerHist(
      commandeModif(
        'Restituer les parties soustraites',
        (g: Geometrie) => api.modifierElement(element.id, { geometrie: g }),
        avant,
        apres,
      ),
    )
  }
  return (
    <p className="hint">
      {nb > 1 ? `${nb} parties soustraites` : 'Une partie soustraite'} (autre zone à l'intérieur).{' '}
      <button type="button" className="lien-reset" onClick={restituer}>
        Restituer
      </button>
    </p>
  )
}

function ArrondiAngles({
  scenario,
  element,
}: {
  scenario: ScenarioDetail
  element: ElementScenario
}) {
  const modifier = useModifierElement(scenario.id)
  const enregistrerHist = useHistoriqueStore((s) => s.enregistrer)
  const valeurServeur =
    element.geometrie.type === 'polygone' ? (element.geometrie.rayon_angles ?? 0) : 0
  const [valeur, setValeur] = useState(valeurServeur)
  useEffect(() => setValeur(valeurServeur), [element.id, valeurServeur])
  const enregistrer = () => {
    if (element.geometrie.type !== 'polygone' || valeur === valeurServeur) return
    const avant = element.geometrie
    const apres = { ...element.geometrie, rayon_angles: valeur }
    modifier.mutate({ elementId: element.id, data: { geometrie: apres } })
    enregistrerHist(
      commandeModif(
        'Arrondi des angles',
        (g: Geometrie) => api.modifierElement(element.id, { geometrie: g }),
        avant,
        apres,
      ),
    )
  }
  return (
    <label>
      Arrondi des angles ({valeur.toFixed(1)})
      <input
        type="range"
        min={0}
        max={3}
        step={0.1}
        value={valeur}
        onChange={(e) => setValeur(Number(e.target.value))}
        onMouseUp={enregistrer}
        onTouchEnd={enregistrer}
        onKeyUp={enregistrer}
      />
    </label>
  )
}

function SectionRendement({
  scenario,
  element,
}: {
  scenario: ScenarioDetail
  element: ElementScenario
}) {
  const queryClient = useQueryClient()
  const [manuel, setManuel] = useState('')
  const invalider = () =>
    queryClient.invalidateQueries({ queryKey: ['scenarios', scenario.id] })

  return (
    <>
      <h3>Rendement</h3>
      {element.dernier_rendement ? (
        <p className="hint">
          Dernier : <strong>{element.dernier_rendement.valeur} {element.dernier_rendement.unite}</strong>{' '}
          ({element.dernier_rendement.methode},{' '}
          {new Date(element.dernier_rendement.timestamp).toLocaleDateString('fr-FR')})
        </p>
      ) : (
        <p className="hint">Aucune estimation.</p>
      )}
      <button
        type="button"
        onClick={async () => {
          await api.estimerRendement(element.id, {
            pratique_culturale: element.attributs?.pratique_culturale ?? null,
            projet_id_reference: `PRJ-${scenario.terrain_id}`,
          })
          invalider()
        }}
      >
        Estimer via le module ERP (mock)
      </button>
      <div className="rendement-manuel">
        <input
          type="number"
          step="any"
          value={manuel}
          onChange={(e) => setManuel(e.target.value)}
          placeholder="kg/an"
        />
        <button
          type="button"
          disabled={manuel === ''}
          onClick={async () => {
            await api.rendementManuel(element.id, Number(manuel))
            setManuel('')
            invalider()
          }}
        >
          Saisie manuelle
        </button>
      </div>
    </>
  )
}

function formatterMesureAvecUnites(
  valeurGrille: number,
  type: 'aire' | 'longueur',
  tailleCellule: number,
  unites: 'metrique' | 'imperial',
): string {
  if (unites === 'metrique') {
    return formatterMesure({ type, valeur: valeurGrille }, tailleCellule)
  }
  const PIEDS = 3.280839895
  const metres = type === 'aire' ? valeurGrille * tailleCellule ** 2 : valeurGrille * tailleCellule
  const converti = type === 'aire' ? metres * PIEDS * PIEDS : metres * PIEDS
  return `${converti.toLocaleString('fr-FR', { maximumFractionDigits: converti < 10 ? 2 : 1 })} ${type === 'aire' ? 'ft²' : 'ft'}`
}

// Regroupement (spec 8) : évalué par ses enfants dès qu'il en a ; sa surface
// propre n'est alors plus comptée dans les indicateurs (pas de double comptage).
function EvaluationRegroupement({
  element,
  elements,
}: {
  element: ElementScenario
  elements: ElementScenario[]
}) {
  const nb = elements.filter((e) => e.parent_id === element.id).length
  if (nb === 0 && element.categorie_erp !== 'ELT') return null
  return (
    <p className="hint">
      {nb > 0
        ? `Évalué par ses ${nb} élément${nb > 1 ? 's' : ''} : sa propre surface n'est pas comptée dans les indicateurs.`
        : 'Sans élément détaillé : évalué sur sa propre estimation (surface, attributs).'}
    </p>
  )
}
