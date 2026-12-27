import type { CameraControls } from "@react-three/drei";
import { Html, Line } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import {
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate, useParams } from "react-router-dom";
import { type Mesh, Plane, Raycaster, Vector2, Vector3 } from "three";

import type { ReliefTerrain, Terrain } from "../api/client";
import { useMe, useModifierLimites, useRelief, useTerrain } from "../api/hooks";
import { BarreApplication } from "../cadre/BarreApplication";
import { BasculeCadastre, SourceCadastre } from "../canvas/BasculeCadastre";
import { LibelleTerrain } from "../components/LibelleTerrain";
import {
  calculerEmprise,
  contourParcelle,
  sommetsSol,
} from "../canvas/emprise";
import {
  COULEUR_CONTOUR_ZONE,
  COULEUR_SELECTION,
} from "../canvas/iconRegistry";
import type { Point2D } from "../canvas/projection";
import { useFilTerrain, useSuffixeTerritoire } from "../state/contexteTerritoire";
import { useUIStore } from "../state/uiStore";
import { localVersGrille, type PointLocal } from "../utils/geo";
import { estTerritoire } from "../utils/territoire";
import {
  deplacerSommet,
  type EtatLimites,
  insererMilieu,
  memesLimites,
  milieux,
  NB_SOMMETS_MIN,
  supprimerSommet,
  surfaceM2,
  translationNulle,
} from "./limites";
import {
  altitudeGrille,
  draperPolyligne,
  grilleVersScene,
  type RepereScene,
} from "./relief";
import {
  CanvasCarte,
  LegendeRelief,
  SelecteurExageration,
  SolRelief,
  type TailleCanvas,
} from "./sceneCommune";
import { cadrerSurPoints, versTuples } from "./camera";

// Inclinaison plus faible que la carte : on édite un contour, vu d'assez haut.
const INCLINAISON_LIMITES = 0.55;
const SANS_TRANSLATION: PointLocal = { est: 0, nord: 0 };

type Mode = "sommets" | "deplacer";
type Glisser =
  | { type: "sommet"; indice: number }
  | { type: "translation"; depart: PointLocal; translationDepart: PointLocal };

// Vue « Limites du terrain » (hors design) : ajuster le polygone de la parcelle
// sur le relief réel — déplacer, ajouter, supprimer des sommets — et, en
// dernier recours, déplacer le terrain entier. Commune à tous les scénarios du
// terrain ; réservée au propriétaire (contrôlé aussi côté serveur).
export function LimitesTerrainPage() {
  const terrainId = Number(useParams().terrainId);
  const { data: terrain, isLoading, error } = useTerrain(terrainId);
  const suffixe = useSuffixeTerritoire();
  const fil = useFilTerrain(terrain);
  const { data: relief, isLoading: reliefEnCours } = useRelief(terrainId);
  const { data: me } = useMe();

  let contenu;
  if (isLoading || reliefEnCours)
    contenu = <p className="page-message">Chargement…</p>;
  else if (error || !terrain)
    contenu = <p className="page-message">Terrain introuvable.</p>;
  else if (terrain.owner_id !== null && terrain.owner_id !== me?.id)
    contenu = (
      <p className="page-message">
        Seul le propriétaire du terrain peut en modifier les limites.
      </p>
    );
  else contenu = <EditeurLimites terrain={terrain} relief={relief ?? null} />;

  return (
    <div className="scenario-layout">
      <BarreApplication
        application="permadesign"
        filAriane={[
          ...fil,
          {
            libelle: <LibelleTerrain terrain={terrain} />,
            vers: `/terrains/${terrainId}${suffixe}`,
            extensible: true,
          },
          { libelle: estTerritoire(terrain) ? "Limites du territoire" : "Limites du terrain" },
        ]}
      />
      <div className="scenario-body">{contenu}</div>
    </div>
  );
}

function etatInitial(terrain: Terrain): EtatLimites {
  const contour = contourParcelle(terrain.contour);
  return {
    sommets: sommetsSol(contour, calculerEmprise(contour)).map(([x, y]) => ({
      x,
      y,
    })),
    translation: SANS_TRANSLATION,
  };
}

function EditeurLimites({
  terrain,
  relief,
}: {
  terrain: Terrain;
  relief: ReliefTerrain | null;
}) {
  const navigate = useNavigate();
  const suffixe = useSuffixeTerritoire();
  const nature = estTerritoire(terrain) ? "territoire" : "terrain";
  const enregistrer = useModifierLimites(terrain.id);
  const exageration = useUIStore((s) => s.exagerationRelief);
  const controlsRef = useRef<CameraControls>(null);
  const solRef = useRef<Mesh>(null);
  const pointeurRef = useRef<
    ((x: number, y: number) => PointLocal | null) | null
  >(null);
  const [tailleCanvas, setTailleCanvas] = useState<TailleCanvas>({
    largeur: 0,
    hauteur: 0,
  });

  const initial = useMemo(() => etatInitial(terrain), [terrain]);
  const [etat, setEtat] = useState<EtatLimites>(initial);
  const [historique, setHistorique] = useState<EtatLimites[]>([]);
  const [mode, setMode] = useState<Mode>("sommets");
  const glisser = useRef<Glisser | null>(null);
  const etatRef = useRef(etat);
  etatRef.current = etat;

  // Repère du sol (fixe) et repère du polygone (translation d'ensemble comprise).
  // Altitude de référence : centre du polygone initial.
  const rsSol: RepereScene = useMemo(() => {
    const e = calculerEmprise(initial.sommets.map((p) => [p.x, p.y]));
    const centre = { x: (e.minX + e.maxX) / 2, y: (e.minY + e.maxY) / 2 };
    return {
      repere: terrain,
      altitudeReference: relief ? altitudeGrille(relief, terrain, centre)! : 0,
      exageration,
    };
  }, [terrain, relief, exageration, initial]);
  const rs: RepereScene = useMemo(
    () => ({ ...rsSol, translation: etat.translation }),
    [rsSol, etat.translation],
  );

  const modifie = !memesLimites(etat, initial);
  const deplace = !translationNulle(etat.translation);

  const memoriser = () =>
    setHistorique((h) => [...h.slice(-49), etatRef.current]);
  const annuler = useCallback(() => {
    setHistorique((h) => {
      if (h.length === 0) return h;
      setEtat(h[h.length - 1]);
      return h.slice(0, -1);
    });
  }, []);

  // Cadrage initial sur le polygone, une fois le canvas dimensionné.
  const cadre = useRef(false);
  const cadrer = (transition: boolean) =>
    cadrerSurPoints(
      controlsRef.current,
      etatRef.current.sommets.map((p) => grilleVersScene(p, relief, rs)),
      transition,
    );
  useEffect(() => {
    if (cadre.current || tailleCanvas.largeur === 0 || !controlsRef.current)
      return;
    cadre.current = true;
    void controlsRef.current.rotateTo(0, INCLINAISON_LIMITES, false);
    cadrer(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tailleCanvas]);

  // Ctrl+Z : annuler la dernière modification.
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        annuler();
      }
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [annuler]);

  // Glisser (sommet ou terrain entier) : suivi au niveau de la fenêtre.
  useEffect(() => {
    const bouger = (e: PointerEvent) => {
      const g = glisser.current;
      const local = g && pointeurRef.current?.(e.clientX, e.clientY);
      if (!g || !local) return;
      if (g.type === "sommet") {
        const t = etatRef.current.translation;
        const p = localVersGrille(
          { est: local.est - t.est, nord: local.nord - t.nord },
          terrain,
        );
        setEtat((s) => ({
          ...s,
          sommets: deplacerSommet(s.sommets, g.indice, arrondir(p)),
        }));
      } else {
        setEtat((s) => ({
          ...s,
          translation: {
            est: g.translationDepart.est + local.est - g.depart.est,
            nord: g.translationDepart.nord + local.nord - g.depart.nord,
          },
        }));
      }
    };
    const lacher = () => {
      glisser.current = null;
    };
    window.addEventListener("pointermove", bouger);
    window.addEventListener("pointerup", lacher);
    return () => {
      window.removeEventListener("pointermove", bouger);
      window.removeEventListener("pointerup", lacher);
    };
  }, [terrain]);

  const saisirSommet = (e: React.PointerEvent, indice: number) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    memoriser();
    glisser.current = { type: "sommet", indice };
  };
  const saisirMilieu = (e: React.PointerEvent, arete: number) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    memoriser();
    const { sommets, indice } = insererMilieu(etatRef.current.sommets, arete);
    setEtat((s) => ({ ...s, sommets }));
    glisser.current = { type: "sommet", indice };
  };
  const retirerSommet = (e: React.MouseEvent, indice: number) => {
    e.preventDefault();
    e.stopPropagation();
    const sommets = supprimerSommet(etatRef.current.sommets, indice);
    if (!sommets) return;
    memoriser();
    setEtat((s) => ({ ...s, sommets }));
  };

  // Mode « déplacer le terrain » : le glisser gauche sur la scène translate le
  // polygone (intercepté avant les contrôles de caméra ; Maj = rotation).
  const surPointerDownCapture = (e: React.PointerEvent) => {
    if (mode !== "deplacer" || e.button !== 0 || e.shiftKey) return;
    if (!(e.target instanceof HTMLCanvasElement)) return;
    const depart = pointeurRef.current?.(e.clientX, e.clientY);
    if (!depart) return;
    e.stopPropagation();
    memoriser();
    glisser.current = {
      type: "translation",
      depart,
      translationDepart: etatRef.current.translation,
    };
  };

  const valider = () => {
    if (deplace) {
      const distance = Math.hypot(etat.translation.est, etat.translation.nord);
      const ok = window.confirm(
        `Déplacer tout le terrain de ${distance.toFixed(2)} m ?\n\n` +
          "La position réelle de TOUS les éléments de TOUS les scénarios de ce terrain " +
          "sera décalée d’autant (coordonnées GPS, livraisons à l’ERP, intégrations). " +
          "À réserver à la correction d’une erreur de positionnement.",
      );
      if (!ok) return;
    }
    enregistrer.mutate(
      {
        contour: etat.sommets.map((p) => [p.x, p.y] as [number, number]),
        translation_est_m: etat.translation.est,
        translation_nord_m: etat.translation.nord,
      },
      { onSuccess: () => navigate(`/terrains/${terrain.id}${suffixe}`) },
    );
  };

  const couleurContour =
    mode === "deplacer" || deplace ? COULEUR_SELECTION : COULEUR_CONTOUR_ZONE;
  const pointsContour = useMemo(
    () =>
      versTuples(draperPolyligne(etat.sommets, relief, rs, true, 0.5, 0.08)),
    [etat.sommets, relief, rs],
  );

  return (
    <div
      className={`canvas-wrapper carte3d limites-terrain${mode === "deplacer" ? " mode-deplacer" : ""}`}
      onPointerDownCapture={surPointerDownCapture}
    >
      <CanvasCarte controlsRef={controlsRef} onTaille={setTailleCanvas}>
        <SolRelief
          terrain={terrain}
          relief={relief}
          rs={rsSol}
          sommets={initial.sommets}
          grille={false}
          meshRef={solRef}
        />
        <Pointeur solRef={solRef} pointeurRef={pointeurRef} />
        <Line points={pointsContour} color={couleurContour} lineWidth={3} />
        {/* Poignées toujours montées (masquées en CSS hors mode sommets) : le
            démontage des Html drei pendant un rendu produit des avertissements. */}
        {etat.sommets.map((p, i) => {
          const s = grilleVersScene(p, relief, rs, 0.1);
          return (
            <Html
              key={`s${i}`}
              position={[s.x, s.y, s.z]}
              center
              zIndexRange={[20, 10]}
            >
              <div
                className="poignee-limite"
                onPointerDown={(e) => saisirSommet(e, i)}
                onContextMenu={(e) => retirerSommet(e, i)}
                onDoubleClick={(e) => retirerSommet(e, i)}
                title={
                  etat.sommets.length > NB_SOMMETS_MIN
                    ? "Glisser pour déplacer · clic droit ou double-clic pour supprimer"
                    : "Glisser pour déplacer"
                }
              />
            </Html>
          );
        })}
        {milieux(etat.sommets).map((p, i) => {
          const s = grilleVersScene(p, relief, rs, 0.1);
          return (
            <Html
              key={`m${i}`}
              position={[s.x, s.y, s.z]}
              center
              zIndexRange={[20, 10]}
            >
              <div
                className="poignee-milieu"
                onPointerDown={(e) => saisirMilieu(e, i)}
                title="Ajouter un sommet ici (glisser pour le placer)"
              >
                +
              </div>
            </Html>
          );
        })}
      </CanvasCarte>

      <div className="canvas-outils-vue">
        <button
          type="button"
          className="canvas-hud-btn"
          onClick={() => cadrer(true)}
          title="Cadrer sur le polygone"
        >
          ⤢ Ajuster
        </button>
        <SelecteurExageration />
        <BasculeCadastre />
      </div>
      <SourceCadastre />

      <aside className="limites-panneau">
        <h3>Limites du {nature}</h3>
        <p className="limites-info">
          Les limites sont communes à <strong>tous les scénarios</strong> du
          terrain.
        </p>
        <div className="bascule limites-modes">
          <button
            type="button"
            className={mode === "sommets" ? "actif" : ""}
            onClick={() => setMode("sommets")}
          >
            Ajuster les sommets
          </button>
          <button
            type="button"
            className={mode === "deplacer" ? "actif" : ""}
            onClick={() => setMode("deplacer")}
            title="À éviter : déplace aussi tous les éléments de tous les scénarios"
          >
            Déplacer le {nature} ⚠
          </button>
        </div>
        {mode === "sommets" ? (
          <p className="limites-aide">
            Glissez un sommet pour le déplacer · « + » pour en ajouter un · clic
            droit ou double-clic pour supprimer · Ctrl+Z pour annuler.
          </p>
        ) : (
          <p className="limites-aide">
            Glissez le {nature} pour le déplacer (Maj + glisser : rotation de la
            vue).
          </p>
        )}
        {(mode === "deplacer" || deplace) && (
          <p className="limites-alerte">
            ⚠ Déplacer le {nature} décale la position réelle de{" "}
            <strong>tous les éléments de tous les scénarios</strong>{" "}
            (coordonnées GPS, livraisons à l’ERP) : effets de bord possibles à
            l’intégration. À réserver à la correction d’une erreur de
            positionnement.
            {deplace && (
              <>
                <br />
                Déplacement : {etat.translation.est.toFixed(2)} m est,{" "}
                {etat.translation.nord.toFixed(2)} m nord.{" "}
                <button
                  type="button"
                  className="lien"
                  onClick={() => {
                    memoriser();
                    setEtat((s) => ({ ...s, translation: SANS_TRANSLATION }));
                  }}
                >
                  Annuler le déplacement
                </button>
              </>
            )}
          </p>
        )}
        <p className="limites-mesures">
          {etat.sommets.length} sommets ·{" "}
          {formaterSurface(surfaceM2(etat.sommets, terrain.taille_cellule_m))}
        </p>
        {enregistrer.error && (
          <p className="erreur">{enregistrer.error.message}</p>
        )}
        <div className="limites-actions">
          <button
            type="button"
            onClick={annuler}
            disabled={historique.length === 0}
          >
            ↶ Annuler
          </button>
          <button
            type="button"
            onClick={() => {
              memoriser();
              setEtat(initial);
            }}
            disabled={!modifie}
          >
            Réinitialiser
          </button>
          <button type="button" onClick={() => navigate(`/terrains/${terrain.id}${suffixe}`)}>
            {modifie ? "Abandonner" : "Fermer"}
          </button>
          <button
            type="button"
            className="primaire"
            onClick={valider}
            disabled={!modifie || enregistrer.isPending}
          >
            {enregistrer.isPending ? "Enregistrement…" : "Enregistrer"}
          </button>
        </div>
      </aside>

      {relief ? (
        <LegendeRelief relief={relief} />
      ) : (
        <div className="carte3d-legende">Relief non importé — sol plat</div>
      )}
    </div>
  );
}

// Point local (m) sous le curseur : intersection avec le sol, sinon avec le
// plan horizontal de référence (hors de l'emprise du relief).
function Pointeur({
  solRef,
  pointeurRef,
}: {
  solRef: RefObject<Mesh | null>;
  pointeurRef: RefObject<((x: number, y: number) => PointLocal | null) | null>;
}) {
  const { camera, gl } = useThree();
  useEffect(() => {
    const rayon = new Raycaster();
    const plan = new Plane(new Vector3(0, 1, 0), 0);
    pointeurRef.current = (clientX, clientY) => {
      const r = gl.domElement.getBoundingClientRect();
      const ndc = new Vector2(
        ((clientX - r.left) / r.width) * 2 - 1,
        -((clientY - r.top) / r.height) * 2 + 1,
      );
      rayon.setFromCamera(ndc, camera);
      const touche = solRef.current
        ? rayon.intersectObject(solRef.current)[0]
        : undefined;
      const p = touche?.point ?? rayon.ray.intersectPlane(plan, new Vector3());
      return p ? { est: p.x, nord: -p.z } : null;
    };
    return () => {
      pointeurRef.current = null;
    };
  }, [camera, gl, solRef, pointeurRef]);
  return null;
}

function arrondir(p: Point2D): Point2D {
  return { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 };
}

function formaterSurface(m2: number): string {
  return m2 >= 10000 ? `${(m2 / 10000).toFixed(2)} ha` : `${Math.round(m2)} m²`;
}
