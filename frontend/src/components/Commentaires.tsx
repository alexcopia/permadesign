import { useEffect, useMemo, useRef, useState } from 'react'

import type { Commentaire, ElementScenario, ScenarioDetail } from '../api/client'
import {
  useCommentaires,
  useCreerCommentaire,
  useMarquerCommentaire,
  useMarquerCommentairesLus,
  useMe,
  useSupprimerCommentaire,
} from '../api/hooks'
import { useUIStore } from '../state/uiStore'
import {
  estDesigner,
  type FilCommentaires,
  libelleElement,
  organiserFils,
  peutSupprimerCommentaire,
  regrouperParElement,
  signatureCommentaire,
} from '../utils/commentaires'

// Commentaires des lecteurs à l'intention des designers : signés (auteur, date
// UTC), posés sans le stylo. Ce ne sont pas des éléments de design (à la
// différence des annotations) : jamais dans une version. Non lus : notifiés
// (compteur de l'en-tête, icône distincte sur le plan, marque « nouveau »).

// Marque lus les commentaires affichés (une fois affichés à l'utilisateur).
function useMarquerAffichesLus(scenarioId: number, commentaires: Commentaire[]) {
  const marquer = useMarquerCommentairesLus(scenarioId)
  const nonLus = commentaires.filter((c) => !c.lu).map((c) => c.id)
  const cle = nonLus.join(',')
  useEffect(() => {
    if (nonLus.length > 0) marquer.mutate(nonLus)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle])
}

function LigneCommentaire({
  scenario,
  commentaire,
  nouveau,
  nbReponses = 0,
  onRepondre,
}: {
  scenario: ScenarioDetail
  commentaire: Commentaire
  // Non lu à l'ouverture (la marque reste le temps de la consultation).
  nouveau: boolean
  nbReponses?: number
  onRepondre: () => void
}) {
  const { data: moi } = useMe()
  const marquer = useMarquerCommentaire(scenario.id)
  const supprimer = useSupprimerCommentaire(scenario.id)
  const origine = commentaire.parent_id == null
  const classes = ['commentaire', !origine && 'reponse', commentaire.traite && 'traite', nouveau && 'nouveau']
  return (
    <li className={classes.filter(Boolean).join(' ')}>
      <p className="commentaire-texte">{commentaire.texte}</p>
      <div className="commentaire-pied">
        <span>
          {nouveau && <span className="commentaire-nouveau">nouveau</span>}
          {signatureCommentaire(commentaire)}
        </span>
        <span className="commentaire-actions">
          <button type="button" className="lien-reset" onClick={onRepondre}>
            Répondre
          </button>
          {!origine ? null : estDesigner(scenario.mon_role) ? (
            <label title="Pris en compte par les designers">
              <input
                type="checkbox"
                checked={commentaire.traite}
                onChange={(e) => marquer.mutate({ commentaireId: commentaire.id, traite: e.target.checked })}
              />{' '}
              traité
            </label>
          ) : (
            commentaire.traite && <span className="commentaire-statut">traité</span>
          )}
          {peutSupprimerCommentaire(commentaire, scenario.mon_role, moi?.id) && (
            <button
              type="button"
              className="lien-reset"
              title={
                origine && nbReponses > 0
                  ? `Supprimer le commentaire et ses ${nbReponses} réponse${nbReponses > 1 ? 's' : ''} (définitif)`
                  : 'Supprimer le commentaire (définitif)'
              }
              onClick={() => supprimer.mutate(commentaire.id)}
            >
              supprimer
            </button>
          )}
        </span>
      </div>
    </li>
  )
}

// Ids non lus au premier affichage : la marque « nouveau » reste visible le
// temps de la consultation, même une fois marqués lus côté serveur.
function useNouveaux(commentaires: Commentaire[]) {
  const [nouveaux, setNouveaux] = useState<Set<number>>(() => new Set())
  const cle = commentaires
    .filter((c) => !c.lu)
    .map((c) => c.id)
    .join(',')
  useEffect(() => {
    if (!cle) return
    setNouveaux((n) => new Set([...n, ...cle.split(',').map(Number)]))
  }, [cle])
  return nouveaux
}

function ZoneSaisie({
  placeholder,
  enCours,
  autoFocus = false,
  valeurInitiale = '',
  libelle = 'Commenter',
  onEnvoyer,
  onAnnuler,
}: {
  placeholder: string
  enCours: boolean
  autoFocus?: boolean
  valeurInitiale?: string
  libelle?: string
  onEnvoyer: (texte: string, vider: () => void) => void
  onAnnuler?: () => void
}) {
  const [texte, setTexte] = useState(valeurInitiale)
  const envoyer = () => {
    const t = texte.trim()
    if (t) onEnvoyer(t, () => setTexte(''))
  }
  return (
    <div className="commentaire-saisie">
      <textarea
        rows={2}
        value={texte}
        autoFocus={autoFocus}
        placeholder={placeholder}
        onChange={(e) => setTexte(e.target.value)}
        onFocus={(e) => {
          // Curseur en fin de texte (après la mention « @Nom »).
          const fin = e.currentTarget.value.length
          e.currentTarget.setSelectionRange(fin, fin)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) envoyer()
          if (e.key === 'Escape' && onAnnuler) {
            e.stopPropagation()
            onAnnuler()
          }
        }}
      />
      <div className="commentaire-saisie-actions">
        {onAnnuler && (
          <button type="button" className="lien-reset" onClick={onAnnuler}>
            Annuler
          </button>
        )}
        <button type="button" disabled={!texte.trim() || enCours} onClick={envoyer}>
          {libelle}
        </button>
      </div>
    </div>
  )
}

// Fil de discussion : le commentaire d'origine, ses réponses en retrait et la
// saisie d'une réponse (répondre à une réponse mentionne son auteur et
// prolonge le même fil, un seul niveau comme sur les réseaux sociaux).
function Fil({
  scenario,
  fil,
  nouveaux,
}: {
  scenario: ScenarioDetail
  fil: FilCommentaires
  nouveaux: Set<number>
}) {
  const creer = useCreerCommentaire(scenario.id)
  const { data: moi } = useMe()
  const [reponse, setReponse] = useState<{ mention: string } | null>(null)
  const repondre = (c: Commentaire) =>
    setReponse({ mention: c.parent_id != null && c.auteur_id !== moi?.id ? `@${c.auteur_nom} ` : '' })
  return (
    // Fil traité (case du commentaire d'origine) : tout le fil est grisé.
    <li className={`commentaire-fil${fil.racine.traite ? ' traite' : ''}`}>
      <ul className="commentaires">
        <LigneCommentaire
          scenario={scenario}
          commentaire={fil.racine}
          nouveau={nouveaux.has(fil.racine.id)}
          nbReponses={fil.reponses.length}
          onRepondre={() => repondre(fil.racine)}
        />
      </ul>
      {(fil.reponses.length > 0 || reponse) && (
        <ul className="commentaires commentaire-reponses">
          {fil.reponses.map((r) => (
            <LigneCommentaire
              key={r.id}
              scenario={scenario}
              commentaire={r}
              nouveau={nouveaux.has(r.id)}
              onRepondre={() => repondre(r)}
            />
          ))}
          {reponse && (
            <li>
              <ZoneSaisie
                key={reponse.mention}
                autoFocus
                valeurInitiale={reponse.mention}
                libelle="Répondre"
                placeholder={`Répondre à ${fil.racine.auteur_nom}… (Ctrl+Entrée)`}
                enCours={creer.isPending}
                onAnnuler={() => setReponse(null)}
                onEnvoyer={(texte) =>
                  creer.mutate(
                    { texte, elementId: fil.racine.element_id ?? null, parentId: fil.racine.id },
                    { onSuccess: () => setReponse(null) },
                  )
                }
              />
            </li>
          )}
        </ul>
      )}
    </li>
  )
}

// Bouton en bas de la fiche Élément : ouvre le panneau des commentaires.
export function BoutonCommentairesElement({
  scenario,
  element,
  onOuvrir,
}: {
  scenario: ScenarioDetail
  element: ElementScenario
  onOuvrir: () => void
}) {
  const { data } = useCommentaires(scenario.id)
  const liste = (data ?? []).filter((c) => c.element_id === element.id)
  const nonLus = liste.filter((c) => !c.lu).length
  return (
    <button type="button" className={`bouton-commentaires${nonLus > 0 ? ' non-lus' : ''}`} onClick={onOuvrir}>
      <span aria-hidden>💬</span> Commentaires{liste.length > 0 && ` (${liste.length})`}
      {nonLus > 0 && <span className="pastille">{nonLus} non lu{nonLus > 1 ? 's' : ''}</span>}
    </button>
  )
}

// Panneau des commentaires d'un élément (remplace la fiche le temps de la
// consultation ; « Fermer » revient à la fiche).
export function CommentairesElement({
  scenario,
  element,
  onFermer,
}: {
  scenario: ScenarioDetail
  element: ElementScenario
  onFermer: () => void
}) {
  const { data } = useCommentaires(scenario.id)
  const creer = useCreerCommentaire(scenario.id)
  const liste = (data ?? []).filter((c) => c.element_id === element.id)
  const nouveaux = useNouveaux(liste)
  useMarquerAffichesLus(scenario.id, liste)
  return (
    <div className="commentaires-element">
      <div className="commentaires-entete">
        <h2>
          <span aria-hidden>💬</span> Commentaires
        </h2>
        <button type="button" className="lien-reset" onClick={onFermer} title="Revenir à la fiche de l’élément">
          ✕ Fermer
        </button>
      </div>
      <p className="hint">
        {libelleElement(element)} — avis à l’intention des designers, hors conception.
      </p>
      {liste.length === 0 ? (
        <p className="hint">Aucun commentaire.</p>
      ) : (
        <ul className="commentaires-fils">
          {organiserFils(liste).map((f) => (
            <Fil key={f.racine.id} scenario={scenario} fil={f} nouveaux={nouveaux} />
          ))}
        </ul>
      )}
      <ZoneSaisie
        placeholder="Un avis, une question pour les designers… (Ctrl+Entrée)"
        enCours={creer.isPending}
        onEnvoyer={(texte, vider) => creer.mutate({ texte, elementId: element.id }, { onSuccess: vider })}
      />
    </div>
  )
}

// Fenêtre de tous les commentaires du design, classés par élément, avec un
// nouveau commentaire (sur le scénario ou un élément au choix).
export function FenetreCommentaires({ scenario }: { scenario: ScenarioDetail }) {
  const ouverte = useUIStore((s) => s.fenetreCommentaires)
  const setOuverte = useUIStore((s) => s.setFenetreCommentaires)
  if (!ouverte) return null
  return <FenetreCommentairesOuverte scenario={scenario} onFermer={() => setOuverte(false)} />
}

function FenetreCommentairesOuverte({ scenario, onFermer }: { scenario: ScenarioDetail; onFermer: () => void }) {
  const { data, isLoading } = useCommentaires(scenario.id)
  const creer = useCreerCommentaire(scenario.id)
  const setSelection = useUIStore((s) => s.setSelection)
  const setPanneau = useUIStore((s) => s.setPanneau)
  const demanderCentrage = useUIStore((s) => s.demanderCentrage)
  const [masquerTraites, setMasquerTraites] = useState(false)
  const [cible, setCible] = useState<string>('')
  const tous = useMemo(() => data ?? [], [data])
  const nouveaux = useNouveaux(tous)
  useMarquerAffichesLus(scenario.id, tous)
  const fils = organiserFils(tous).filter((f) => !masquerTraites || !f.racine.traite)
  const filsPar = new Map(fils.map((f) => [f.racine.id, f]))
  // Classement par élément des commentaires d'origine (les réponses suivent leur fil).
  const groupes = regrouperParElement(
    fils.map((f) => f.racine),
    scenario.elements,
  )
  const elementsTries = [...scenario.elements].sort((a, b) =>
    libelleElement(a).localeCompare(libelleElement(b), 'fr'),
  )

  useEffect(() => {
    const echap = (e: KeyboardEvent) => e.key === 'Escape' && onFermer()
    window.addEventListener('keydown', echap)
    return () => window.removeEventListener('keydown', echap)
  }, [onFermer])

  const voir = (e: ElementScenario) => {
    setSelection([e.id])
    demanderCentrage({ type: 'element', id: e.id })
    setPanneau('element')
    onFermer()
  }

  return (
    <div className="modal-backdrop" onClick={onFermer}>
      <div className="modal modal-commentaires" onClick={(e) => e.stopPropagation()}>
        <div className="commentaires-entete">
          <h2>
            <span aria-hidden>💬</span> Commentaires du design
          </h2>
          <button type="button" className="lien-reset" onClick={onFermer}>
            ✕ Fermer
          </button>
        </div>
        <p className="hint">
          Avis des lecteurs à l’intention des designers, classés par élément. Ils ne font pas partie de la
          conception : ni dans les versions, ni dans les livraisons.
        </p>

        <div className="commentaires-nouveau">
          <label>
            Nouveau commentaire sur
            <select value={cible} onChange={(e) => setCible(e.target.value)}>
              <option value="">le scénario (général)</option>
              {elementsTries.map((e) => (
                <option key={e.id} value={e.id}>
                  {libelleElement(e)}
                </option>
              ))}
            </select>
          </label>
          <ZoneSaisie
            placeholder="Votre commentaire… (Ctrl+Entrée)"
            enCours={creer.isPending}
            onEnvoyer={(texte, vider) =>
              creer.mutate({ texte, elementId: cible ? Number(cible) : null }, { onSuccess: vider })
            }
          />
        </div>

        {tous.some((c) => c.traite) && (
          <label className="champ-booleen">
            <input type="checkbox" checked={masquerTraites} onChange={(e) => setMasquerTraites(e.target.checked)} />{' '}
            Masquer les commentaires traités
          </label>
        )}

        {isLoading ? (
          <p className="hint">Chargement…</p>
        ) : groupes.length === 0 ? (
          <p className="hint">Aucun commentaire.</p>
        ) : (
          groupes.map((g) => (
            <section key={g.cle} className="commentaires-groupe">
              <h3>
                {g.element ? (
                  <button type="button" className="commentaire-cible" onClick={() => voir(g.element!)} title="Voir sur le plan">
                    {g.libelle}
                  </button>
                ) : (
                  g.libelle
                )}
                <span className="hint">
                  {' '}
                  · {g.commentaires.length} fil{g.commentaires.length > 1 ? 's' : ''}
                </span>
              </h3>
              <ul className="commentaires-fils">
                {g.commentaires.map((c) => (
                  <Fil key={c.id} scenario={scenario} fil={filsPar.get(c.id)!} nouveaux={nouveaux} />
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  )
}

// Saisie flottante (clic droit « Commenter… ») : même boîte que l'annotation,
// posée à l'endroit du clic. Ctrl+Entrée envoie, Échap annule.
export function SaisieCommentaireFlottante({ scenario }: { scenario: ScenarioDetail }) {
  const saisie = useUIStore((s) => s.saisieCommentaire)
  const setSaisie = useUIStore((s) => s.setSaisieCommentaire)
  const creer = useCreerCommentaire(scenario.id)
  const [texte, setTexte] = useState('')
  const boiteRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null)

  // Nouvelle saisie : texte vide, boîte gardée dans le cadre de la carte.
  useEffect(() => {
    setTexte('')
    if (!saisie) return setPosition(null)
    const parent = boiteRef.current?.parentElement
    const l = parent?.clientWidth ?? Infinity
    const h = parent?.clientHeight ?? Infinity
    setPosition({ x: Math.max(8, Math.min(saisie.x, l - 290)), y: Math.max(8, Math.min(saisie.y, h - 170)) })
  }, [saisie])
  // Changement de scénario : la saisie en cours est abandonnée.
  useEffect(() => () => setSaisie(null), [scenario.id, setSaisie])

  const element = saisie ? scenario.elements.find((e) => e.id === saisie.elementId) : undefined
  if (!saisie || !element) return <div ref={boiteRef} hidden />
  const fermer = () => setSaisie(null)
  const envoyer = () => {
    const t = texte.trim()
    if (t) creer.mutate({ texte: t, elementId: element.id }, { onSuccess: fermer })
  }
  return (
    <div
      ref={boiteRef}
      className="annotation-boite commentaire-flottant"
      style={{ left: position?.x ?? saisie.x, top: position?.y ?? saisie.y }}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="annotation-barre fixe">
        <span className="commentaire-flottant-titre" title="Commentaire signé, à l’intention des designers">
          💬 {libelleElement(element)}
        </span>
        <button type="button" title="Annuler (Échap)" onClick={fermer}>
          ✕
        </button>
      </div>
      <textarea
        className="annotation-edit"
        autoFocus
        value={texte}
        placeholder="Votre commentaire pour les designers…"
        onChange={(e) => setTexte(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Escape') fermer()
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) envoyer()
        }}
      />
      <div className="commentaire-flottant-pied">
        <span className="hint">Ctrl+Entrée</span>
        <button type="button" disabled={!texte.trim() || creer.isPending} onClick={envoyer}>
          Envoyer
        </button>
      </div>
    </div>
  )
}

// Bouton de l'en-tête : ouvre la fenêtre des commentaires ; notifie les non-lus.
export function BoutonCommentairesEntete({ scenarioId }: { scenarioId: number }) {
  const { data } = useCommentaires(scenarioId)
  const setOuverte = useUIStore((s) => s.setFenetreCommentaires)
  const total = data?.length ?? 0
  const nonLus = (data ?? []).filter((c) => !c.lu).length
  return (
    <button
      type="button"
      className={`badge-commentaires${nonLus > 0 ? ' non-lus' : ''}`}
      onClick={() => setOuverte(true)}
      title={
        nonLus > 0
          ? `${nonLus} commentaire${nonLus > 1 ? 's' : ''} non lu${nonLus > 1 ? 's' : ''} — ouvrir les commentaires du design`
          : `Commentaires du design (${total})`
      }
    >
      💬 {nonLus > 0 ? nonLus : total}
    </button>
  )
}
