# CLAUDE.md — Guide de reprise du projet PermaDesign

Prototype web **standalone** de conception permacole. Domaine et code en
**français** (noms de variables, fonctions, commentaires, UI). Spécification de
référence : `permadesign-spec.md` (+ `01_synthese_methodologique_glossaire.md`,
`02_entites_modele_donnees.md`, `03_ERP_guild_API.yaml`).

Les intégrations externes passent par des ports (`backend/app/ports/` →
`backend/app/adapters/`). **Réelles** : géocodage (Nominatim / OpenStreetMap) et
altimétrie (IGN ; `PERMADESIGN_ALTIMETRIE=mock` hors ligne). **Mockées**
(`*_mock.py`) : évaluation permacole, rendement, ressources liées par l'ERP, capture
PermaGuild. **Au choix**, mockées par défaut :
- climat et pédologie, relus dans PermaGuild (`lieu_permaguild.py`) si
  `PERMADESIGN_PERMAGUILD_URL`, `_COMPTE` et `_MOT_DE_PASSE` sont définis (`_RAYON_KM` :
  5 par défaut). Prendre un compte de service dédié : tout ce qu'il voit devient lisible
  par les utilisateurs de PermaDesign ;
- référentiel de guildes et livraison à l'ERP (`erp_http.py`) si `PERMADESIGN_ERP_URL`,
  `_COMPTE` et `_MOT_DE_PASSE` sont définis. Ce compte de l'ERP doit y avoir la permission
  `project.deliver_for_designers` (un superutilisateur l'a). Les ressources liées ne sont alors plus simulées : il n'y en a pas.

## Stack

- **Backend** : FastAPI, SQLAlchemy 2.0 (typed `Mapped`), SQLite, Pydantic v2,
  pytest. Python 3.12+ (venv actuelle : 3.14). Hexagonal ports/adapters.
- **Frontend** : React 19 + TypeScript, PixiJS v8 (`@pixi/react`), Vite,
  Zustand (état UI), React Query (état serveur), Vitest. TypeScript **figé en
  5.9** (compat `openapi-typescript`).

## Lancer le projet

```bash
# Backend (terminal 1) — depuis backend/
cd backend
.venv/bin/uvicorn app.main:app --port 8000        # ajouter --reload en dev
# Premier lancement : crée+seed backend/permadesign.db.

# Frontend (terminal 2) — depuis frontend/
cd frontend
npm run dev                                         # Vite sur :5173
```

⚠️ **uvicorn n'est PAS lancé avec `--reload` par défaut** : après une
modification backend, il faut le redémarrer pour la prendre en compte.

### Comptes de démo (login obligatoire)

Créés au démarrage **sauf en production** (`seed_initial`).

- `demo@permacopia.fr` / `demo1234` — **propriétaire** du terrain+scénario démo.
- `collab@permacopia.fr` / `collab1234` — **éditeur** partagé sur ce scénario.

## Boucle de vérification (à lancer avant de conclure une tâche)

```bash
# Frontend (depuis frontend/)
npx tsc -b            # typecheck (doit être silencieux)
npx vitest run        # 259 tests
npm run build         # tsc -b && vite build
npm run lint          # oxlint (optionnel)

# Backend (depuis backend/)
.venv/bin/python -m pytest -q     # 471 tests (dont alignement migrations ↔ modèles)
```

⚠️ **Toujours `cd` dans le bon dossier** : les commandes npm/tsc depuis la
racine échouent (pas de package.json), et le cwd du shell persiste entre appels.

## Régénérer les types (après tout changement de schéma/API backend)

```bash
cd backend  && .venv/bin/python scripts/export_openapi.py   # écrit backend/openapi.json
cd frontend && npm run generate:types                       # → src/types/api.d.ts
```

## Gotchas importants

- **Changement de schéma → migration Alembic** (plus de `create_all` au
  démarrage : `app/migrations.py` fait `upgrade head`, et marque au schéma
  initial une base créée avant Alembic). Après modification de `models.py` :
  `cd backend && .venv/bin/alembic revision --autogenerate -m "<message>"`,
  relire le fichier généré dans `migrations/versions/`, puis redémarrer le
  backend. `tests/test_infra.py` échoue si une migration manque. (Les tests
  gardent `create_all` sur SQLite en mémoire.)
- **Secret JWT** : `PERMADESIGN_ENV=production` exige `PERMADESIGN_SECRET`
  (≥ 32 caractères, ≠ défaut de dev), sinon le backend refuse de démarrer.
- **CI** (`.github/workflows/ci.yml`) : pytest, fraîcheur de `openapi.json` et
  `api.d.ts`, vitest, build, lint.
- **Versions de scénario** (`VersionScenario`, `services/versions.py`) :
  instantanés **immuables** (état complet en JSON ; triggers SQLite qui
  refusent UPDATE / DELETE, migration 0009 et `after_create` pour create_all), nommés et numérotés (1.0, 1.1… proposés). Dériver un scénario
  (`POST /terrains/{id}/scenarios` avec `depuis_scenario_id`, ou
  `/scenarios/{id}/dupliquer`) prend d'office un instantané du parent (réutilise
  la dernière version si rien n'a changé) : `Scenario.version_origine_id` et
  description par défaut « Dérivé de « X » vN » ; sinon « Scénario initial ».
  Consultation en lecture seule : route `/scenarios/:id/versions/:vid`
  (`GET /scenarios/{id}/versions/{vid}/scenario`, détail reconstitué depuis
  l'instantané avec des objets ORM transitoires ; `version_consultee` non nul) :
  bandeau, pas d'indicateurs / signalements / notation ni de modelé 3D.
- **Livraison à l'ERP** (spec §10 ; `services/livraison.py`, port
  `livraison_erp`) : livrer = publier une **version** (choisie, ou l'état actuel :
  sa dernière version s'il n'a pas changé, sinon une version d'origine
  `livraison` prise d'office) ; livrable immuable côté ERP, pas de calcul de
  différences. On choisit un **habitat**, jamais une prestation ni une étape : l'ERP
  fournit les habitats du designer et l'indice, tracés dans `LivraisonVersion` ;
  l'afficher au client ou le lier à un projet se fait dans l'ERP. Le mock propose des
  habitats « Simulation, rien n'est envoyé ». Tout scénario est livrable (le scénario de référence n'est
  qu'un repère). Les références ERP attribuées (`reference_externe`) sont hors
  conception : exclues de l'empreinte des versions. Historique : les points de
  contrôle git puis l'export par comparaison (versions `export_erp`) ont été
  remplacés (migrations 0010-0011).
- **Guilde ou implantation** : on choisit une guilde (`guilde_modele`, « guild:42 » dans
  l'ERP, un simple numéro dans le référentiel fictif), mais ce qu'on **dessine est
  toujours une implantation de guilde**. La livraison les envoie à part
  (`implantations` : élément, guilde, position GPS, contour) ; l'ERP crée dans
  PermaGuild celles qui n'existent pas, au premier des statuts, et rend leur
  référence. Il ne déplace ni ne modifie celles qui existent. Une guilde dessinée sans
  guilde choisie n'est pas implantée (`guildes_sans_modele`, dit à l'écran).
- **Droit de designer** (`User.est_designer`, `dependencies.exiger_designer`) : seul un
  designer voit et utilise l'export. Accordé par `python -m app.designers <adresse>`
  (`--retirer`), jamais par le compte lui-même : l'inscription est ouverte et l'ERP se fie
  à l'adresse que PermaDesign lui envoie (`X-Designer`) pour ouvrir les habitats. Les
  guildes privées du compte relié (`PERMADESIGN_ERP_COMPTE`) ne sont montrées qu'au
  designer de même adresse. À remplacer par les comptes communs.
- **Lien de lecture** (`services/acces.py`) : l'export confie à l'ERP un chemin relatif
  `/scenarios/…/versions/…#acces=<jeton>` qui ouvre cette version, sans compte. Le jeton
  ne passe que les routes `ROUTES`, en GET, pour cette version et son terrain : toute
  nouvelle route lui est fermée. Seule son empreinte est stockée, une fois l'export
  accepté. Front : `api/lienLecture.ts`, `ConsultationPage.tsx` ; un compte qui a déjà
  accès au scénario arrive sur la page normale. Ce que la consultation ne peut pas lire
  ne doit pas être demandé (`estVisiteur`).
- **Ressources liées par l'ERP** (spec §10.5 ; `services/ressources.py`, port
  `ressources_erp`) : résumé en **cache** par référence ERP (`RessourceLiee`,
  `SynchroRessources`, rafraîchi au-delà de 10 min ou sur demande), **détail
  à la demande** (jamais stocké), liens d'ouverture **résolus par l'ERP**. ERP
  injoignable (`ErpIndisponible`, mock : `PERMADESIGN_ERP=indisponible`) →
  cache daté, `disponible=false`. Hors conception (jamais dans une version).
  Front : section « Ressources liées » de la fiche Élément (`RessourcesLiees.tsx`)
  et **pastille** sur le plan (`useElementsAvecRessources` ; 2D :
  `dessinerPastilleRessources`, rond bois à gauche du badge de signalement,
  tous paliers ; 3D : sprite dans `ElementsDrapes`), masquable par le bouton
  « Ressources » des HUD 2D/3D (`BasculeRessources`, `uiStore.afficherRessources`,
  mémorisé).
- **Annotations ≠ commentaires** (spec 12.19).
  - **Annotation** = **élément de design** : stylo requis, dans les versions et
    l'historique ; fermable unitairement, reprise par l'export PNG sans sa barre.
  - **Commentaire** (`Commentaire`, migrations 0013-0014,
    `services/commentaires.py`) = avis **signé** (auteur, date UTC) d'un
    lecteur aux designers, posé **sans le stylo**. Hors conception (ni
    version, ni dérivation) ; « traité » par les designers (rôle, sans verrou).
  - **Réponses** en fils à un niveau (`parent_id`, migration 0015 ; répondre à
    une réponse → même fil + « @Nom » ; supprimer l'origine supprime le fil ;
    `organiserFils` côté front).
  - **Lu / non lu par utilisateur** (`LectureCommentaire` ; `lu` calculé dans
    `CommentaireOut`, `POST …/commentaires/lus`).
  - Front (`components/Commentaires.tsx`) : saisie flottante au clic droit
    (`uiStore.saisieCommentaire`, boîte d'annotation), bouton en bas de la
    fiche → panneau dédié, fenêtre classée par élément (compteur 💬 de
    l'en-tête), icône bulle sur le plan (`useEtatCommentairesElements`,
    `etatsCommentairesParElement` : orangée si non lus, coche si tous les fils
    sont traités, lignes sinon ; masquable, `BasculeCommentaires`).
  - En lecture (sans le stylo) : fiche Élément en `fieldset` désactivé — ses
    champs restent modifiables de loin ou en vue terrain, qui ne bloquent que
    l'édition à la souris (de loin, les zones restent dessinables :
    `lod.editableDeLoin` ; message : `utils/messageEdition.ts`) —, menu contextuel grisé
    (sauf copier / commenter / afficher-masquer ; de loin, seul coller l'est), bandeau « Lecture seule »
    éphémère en bas de la carte.
- **Climat et pédologie du terrain en cache** (spec 11.4 ;
  `CaracterisationTerrain`, migration 0016, `services/caracterisations.py`,
  ports `climat` / `pedologie`) : estimés puis relus, réestimés si l'ancrage
  ou l'altitude change (empreinte) ; saisie manuelle du propriétaire
  (`PUT /terrains/{id}/climat|pedologie`) prioritaire, `…/reestimer` pour y
  renoncer. Fournis à l'estimation de rendement (tracés). Front : cartes
  Climat et Sol de la fiche du terrain.
  - **Pluies mensuelles** (`…/precipitations` ; moyenne, décennale, centennale,
    `reference` libre) : saisies, nature `precipitations` du même cache, et leur
    somme devient la pluie annuelle du climat ; sinon estimées d'après le climat
    (`services/precipitations.py`, pur), sans être enregistrées. Front :
    `components/Precipitations.tsx`, `utils/precipitations.ts`.
- **Regroupements ELT et évaluation** (spec 8 ; `services/evaluation.py`) :
  un élément qui a des enfants est évalué par eux — ses propres surface,
  compteurs et rendement sortent de la synthèse (pas de double comptage) ;
  payload : `parent_id`, `evalue_par_enfants`. Les **zones** (permacoles,
  fonctionnelles) sont des repères, pas des éléments : comptées dans
  `nb_zones`, hors de `aire_elements_m2` (payload : `est_zone`). La synthèse distingue
  `aire_terrain_m2` (contour), `aire_elements_m2` et `surfaces_zones`.
- **`get_session` committe en succès** (`db.py`), **avant l'envoi de la
  réponse** : dans les routes et gardes, toujours `session: Session = SESSION`
  (portée « function »), jamais `Depends(get_session)`. Les **services ne font
  que `flush`**, jamais `commit`. Le seed réutilise les services → ne pas mettre la
  logique d'autorisation dans les services.
- **Pas d'appel réseau avec des écritures en attente** : SQLite garde le verrou
  d'écriture et bloque toutes les autres requêtes. La route fait
  `session.commit()` avant l'appel, et le service relit ses entrées au retour
  (cf. `creer_terrain`, `importer_mnt`). À appliquer aux ports encore mockés
  (climat, pédologie, rendement, livraison ERP) quand ils deviendront réels.
- **Pas d'écriture sur la boucle asyncio** quand d'autres requêtes écrivent en même
  temps : attendre le verrou y empêche celle qui le tient de valider (500 après 5 s).
  Dans un service `async`, isoler l'écriture dans une fonction ordinaire, appelée par
  `run_in_threadpool` (cf. `mnt.importer_mnt`) ; si la même ligne peut être écrite par
  deux requêtes, le tolérer (cf. `caracterisations._enregistrer`).
- **Catégorie ERP** (spec 4) : éléments naturels du terrain (source, ruisseau,
  relief) CMP par défaut ; zones toujours GNR, imposé par le serveur
  (`_categorie_erp`) et tu dans la fiche Élément. `seed_catalogue` n'ajoute que
  les types manquants : changer un type existant demande une migration (0019).
- **Suppression d'élément annulable** (`ElementSupprime`, migration 0018,
  `services/elements.py`) : le serveur garde 30 jours l'état complet (toutes les
  colonnes via `services/instantanes.py`, relevés, rendements, enfants) et le
  rend par `POST /elements/{id}/restore`, sous les mêmes droits que la
  suppression. Les ids d'éléments ne sont **jamais réattribués**
  (`sqlite_autoincrement`) : flux, annotations et commentaires visent l'ancien id.
  Front : lots supprimés un par un, restaurés en ordre inverse
  (`state/suppressionElements.ts`).
- **Écoulement de l'eau** (spec 12.8 ; `utils/ecoulement.ts`, pur ; menu :
  `canvas/useActionRelief.ts`) : « Adapter au relief » (ruisseau : moindre coût
  dans un couloir autour du tracé) et « Créer l'écoulement » (source : plus
  grande pente, débordement des creux). Sur le relief **du design** : MNT initial
  lissé + modelé exact des ouvrages, au pas de ceux-ci (une baissière de 60 cm
  disparaît au pas du MNT) ; l'eau entre dans un ouvrage et en sort au
  débordement le plus bas. Lire une altitude hors 3D : `utils/altitude.ts`
  (importer `carte3d/relief.ts` embarquerait Three.js dans le plan 2D).
- **Courant des lignes d'eau** (spec 12.8 ; `canvas/courant.ts`, pur) :
  triangles animés vers l'aval, catégorie `eau` du catalogue + géométrie ligne.
  2D : `CourantEau.tsx` (ticker Pixi, sens d'après `useAltitudeDesign`) ; 3D :
  `CourantDrape.tsx` (`useFrame`). Animation hors de React : aucun état par image.
  Préférence `uiStore.animations` (paramètres et `canvas/MenuVue.tsx`).
- **Zones de sol** (spec 5.3 ; type `zone_sol`, `est_zone = 'sol'`) : éléments du
  **terrain** (`terrain_id`), communs à ses scénarios. Créées par
  `POST /terrains/{id}/zones-sol` (propriétaire seul ; un scénario les refuse),
  modifiées et supprimées comme un élément du terrain. Hors évaluation. Calcul
  d'eau : `hydraulique.Donnees.sols` / `infiltrations`, croisés avec la couverture
  par surface du bassin (`BassinReleve.parts`) et sous la baissière (`bassins.le_long`).
  Front : `utils/sols.ts` ; le calque (`state/calqueSols.ts`, `BasculeSols`) fixe
  leur `visible` dans `ScenarioPage`, sans rien enregistrer ; droits :
  `state/droitsSols.ts` (`actions.peutModifier`).
- **Calque du cadastre** (spec 2 ; `utils/cadastre.ts`) : Parcellaire Express (PCI),
  DGFiP / IGN, Géoplateforme, sans clé, France, Licence Ouverte 2.0 (source affichée
  par `SourceCadastre`, gardée sur l'image exportée). Appelé par le navigateur, rien
  n'est enregistré ni évalué. Réglage unique (`uiStore.afficherCadastre`,
  `opaciteCadastre` ; `canvas/BasculeCadastre.tsx`). Cartes Leaflet : tuiles WMTS et
  choix du fond (`components/FondsCarte.tsx`, mémorisé par carte). Plan 2D et 3D : une
  image WMS en EPSG:4326, linéaire comme `utils/geo.ts`, donc posée sans déformation ;
  le plan la redemande selon la vue (`canvas/useCadastrePlan.ts`), la 3D une fois pour
  le relief (`materiauSol.poserCadastre`). Si l'IGN change ses adresses ou ses noms de
  couches : tout est en tête de `utils/cadastre.ts`.
- **Couverture du sol** des zones permacoles (`couverture_sol`, migration 0022) :
  pondère, par surface du bassin, le ruissellement vers les baissières
  (`hydraulique._couvertures`, `bassins.py`) ; la plus petite zone l'emporte,
  prairie supposée ailleurs. `occupation` (mêmes choix, migration 0023), saisie sur
  la baissière ou sa zone, est prioritaire. `aides_choix` d'un champ `liste` :
  infobulle de chaque ligne.
- **Chevauchement de zones permacoles** (spec 5.3 ; `services/decoupe_zones.py`, pur ;
  `zones.conflit`) : solutions `soustraire` / `intermediaire` / `abouter`, déduites des
  géométries actuelles à chaque lecture (`SignalementOut.solutions`), jamais
  enregistrées. `GeometriePolygone.trous` : zones permacoles seulement, omis du JSON
  s'il n'y en a pas (empreintes inchangées). Tout nouveau code qui lit `points` d'une
  zone doit en tenir compte (`forme_shapely` ; front : `geometrieUtils.anneaux`).
- **Baissières** (spec 6.6 ; migration 0020) : à la main, ou par zone
  (`zone_baissieres`, choisie depuis la tuile « Baissière », `VARIANTES`).
  - Backend : `services/trace_baissieres.py` (pur : lignes de niveau, cascade
    alternée), `generation_baissieres.py` (remplacement ; 409 si des retouches
    seraient perdues, `ecraser_retouches`), `baissieres.py` (numéros, dimensions
    par défaut, `signature` : dit si une baissière générée a été retouchée).
    `numero`, `signature` et `pente_terrain_pct` sont des attributs `masque`,
    tenus par le serveur.
  - Front : `utils/baissieres.ts` (pur : repères BS / KP / KL, pentes inversées,
    cascades), `canvas/useBaissieres.ts` (résultat partagé plan / 3D / fiche),
    `state/generationBaissieres.ts` (retracer, en une étape d'historique).
    Sol **identique des deux côtés** (sigma 2 m, nœuds entiers de 1 m, jamais au pas
    du MNT : `ReliefLisse` ↔ `creerSolLisse`), sinon une baissière
    générée serait signalée en pente inversée.
- **Territoires** (spec 15 ; migration 0024) : un `Terrain` d'`echelle` « territoire »,
  mêmes services et mêmes écrans. `TypeCatalogue.echelles` dit où un type se pose
  (`catalogue_territoire.py`).
  - **Terrain intégré** : élément `terrain_integre` du territoire (`terrain_id`),
    nom et limites tenus par le serveur (`services/terrains_integres.py`) ;
    intégrer / retirer : `services/territoires.py`. La base est une projection locale
    par terrain : passer d'une grille à l'autre par `transposer`.
  - **Éléments d'une autre carte** (`GET /terrains/{id}/elements-associes`) : ids
    **négatifs**, `provenance` non nulle, jamais enregistrés. Front : ajoutés à la
    `carte` de `ScenarioPage`, pas au `scenario` (compteurs, signalements, rapport) ;
    `propres()` les écarte. Tout code qui modifie ou relie un élément passe par
    `actions.protection` (`utils/territoire.ts`).
  - Sémiologie : `utils/semiologie.ts` (`iconeDElement`, à préférer à `iconeDuType`
    dès qu'on a l'élément), commune au plan, à la 3D, au rapport et à la légende.
    Échanges : `utils/echanges.ts`. Perspectives : `state/perspectivesTerritoire.ts`.
  - Accrochage et pose en pixels, pas en cellules (`accrochageTerritoire`) ; en 3D,
    `agrandissement(rs)` pour toute dimension en mètres.
  - Navigation : `?territoire=…&depuis=…` (`state/contexteTerritoire.ts`) à garder dans
    tout lien entre les écrans d'un terrain (`useSuffixeTerritoire`).
- **Avancement des calculs longs** (`services/avancement.py`, en mémoire du
  processus ; `GET /scenarios/{id}/avancement`, null si rien ne tourne) : publié par
  le tracé des baissières et `modele_terrain.recalculer`, affichage seulement. Front :
  `state/avancementCalcul.ts` n'interroge que si une réponse tarde (> 0,5 s) ;
  bandeau `components/AvancementCalcul.tsx`.
- **Saisies en attente du serveur** (`state/saisiesEnCours.ts`) : retenues par
  `useModifierElement` et `useRetracerBaissieres` jusqu'à la relecture du scénario.
  La fiche Élément les montre à la place des valeurs du serveur, même rouverte, et
  grise le champ (au-delà de 0,3 s) ou toute la fiche (retracé d'une zone).
- **Dimensionnement hydraulique** (spec 6.7 ; `GET /scenarios/{id}/hydraulique`) :
  `services/hydrologie.py` (formules, sourcées en tête de fichier),
  `services/bassins.py` (surface d'alimentation sur le relief),
  `services/hydraulique.py` (assemblage, cascade). Rien n'est enregistré. Les
  hypothèses sont des attributs `groupe: "hydraulique"` de la baissière ou de sa
  zone ; vides, elles sont estimées. Calcul hors de la boucle asyncio
  (`run_in_threadpool`). Front : `HydrauliqueBaissieres.tsx`.
- **Bulle du plan** (`uiStore.afficherBulle(texte, monde)`, `BulleCanvas`, 2D et
  3D) : issue d'un geste, à son endroit. De loin (`vueTropLoin`), le déplacement
  est refusé ; la suppression ne demande que le stylo et le signale.
- **Texte d'utilisateur → HTML** : uniquement par `utils/markdown.ts`
  (`rendreMarkdown`, assaini par DOMPurify). Les couleurs d'éléments sont
  limitées à `#rrggbb` (schéma `Couleur`).

## Architecture — repères

### Autorisation (identité + habilitation), centrée scénario

- Modèles : `User`, `PartageScenario` (role `viewer`|`editor`), colonnes
  `owner_id`/`visibilite` (`prive`|`public`) sur `Terrain`/`Scenario`.
- JWT bearer HS256 (`config.py`, secret env `PERMADESIGN_SECRET`), bcrypt.
  Token en `localStorage` (`permadesign.token`) + header `Authorization`.
- **Rôle effectif** (`services/permissions.py`) : owner > editor/viewer (partage)
  > viewer si public > sinon 403.
- **Révocation** : `User.version_jeton`, inscrite dans le jeton, est incrémentée
  au changement de mot de passe (la route renvoie un nouveau jeton).
- **Connexion limitée** (`services/limitation.py`, 429) par adresse + email puis
  par adresse, en mémoire du processus. Derrière un proxy, lancer uvicorn avec
  `--proxy-headers --forwarded-allow-ips=<proxy>`, sinon tous les clients
  partagent l'adresse du proxy.
- **Gardes** au niveau des dépendances API (`dependencies.py`), pas des services.
  `tests/test_securite_api.py` appelle **chaque route** à identifiant avec un
  compte sans droit et exige un 403 : une nouvelle route sans garde échoue.
- **Verrou d'édition** (`services/verrou.py`) : un seul éditeur actif
  (`Scenario.editeur_actif_id`, TTL 30 s, heartbeat 10 s, poll 6 s). Le
  propriétaire peut **préempter** ; le designer évincé repasse en lecture.
  Côté front : `state/useVerrouEdition.ts`.

### Relief et modelé du terrain

- MNT du terrain (`MntTerrain`, `services/mnt.py`) : relief **initial**,
  préexistant, jamais modifié par un scénario.
- Modelé (`services/modele_terrain.py`, table `modeles_terrain`) : patch Δz +
  déblai/remblai (m³ en place) par ouvrage (mare, fossé, noue, canal,
  baissière, terrassement), compressés (`lire_deltas`). Recalcul paresseux par empreinte
  (`Scenario.empreinte_modele`) dans `GET /scenarios/{id}` et
  `GET /scenarios/{id}/modele-terrain`.
  Seuls les ouvrages dont les entrées ont changé sont repris (`empreinte_entrees`,
  `empreinte_patch`, migration 0021), à résultat **strictement égal** à un calcul
  complet. Modifier le calcul d'un ouvrage : incrémenter `VERSION_CALCUL`.

### Frontend — état & conventions

- **État serveur → React Query** (`api/hooks.ts`), **état UI → Zustand**
  (`state/uiStore.ts`). L'utilisateur courant est en React Query (`['me']`),
  pas dans uiStore.
- `api/client.ts` : `request<T>` injecte le token, gère les 401 (purge + reload).
- Historique annuler/rétablir : `state/historique.ts`.
- Masquer / afficher (perspectives) : enregistré (`visible`) en tenant le stylo ;
  en lecture, **local à l'affichage** (`uiStore.visibiliteLocale`, appliqué au
  scénario affiché par `ScenarioPage` via `utils/visibiliteLocale.ts`), effacé
  en prenant le stylo.

### Canvas isométrique (`canvas/`)

- **Projection** (`projection.ts`) : iso 2:1 (`DEMI_LARGEUR_TUILE=24`,
  `DEMI_HAUTEUR=12`) ou vue **plan** orthographique (`camera.plan`). Caméra =
  `{panX, panY, zoom, rotation, plan}`, toujours passée explicitement.
  `cadrer()` cadre une liste de points ; `tournerAutourPoint()` pivote autour
  d'un point écran.
- **LOD au zoom** (`lod.ts`) : 4 paliers. **Édition possible tant que la grille
  est visible (paliers 1-3)** ; au palier 4, seules les zones (`est_zone`) se
  dessinent et se remodèlent. Les lignes/courbes
  (géométrie `ligne`) ne sont **pas** réduites en points tant qu'elles sont
  visibles ; les autres éléments non-zone le sont au palier ≥ 3.
- `IsoCanvas.tsx` : préparation des données, rendu Pixi (couches) et
  interactions pointeur (pan/rotation, sélection, poignées, déplacement). Le
  reste est découpé :
  - `useCameraCanvas.ts` : cadrages, vue plan, zoom, animations (boussole,
    recentrage double-clic), demandes de centrage du store ;
  - `useActionsCanvas.ts` : toutes les mutations **historisées** (création,
    suppression, collage, géométrie, annotations, perspectives) ;
  - `usePose.ts` + `poseGeometrie.ts` (pur) : pose d'éléments outil armé ;
  - `useRaccourcisClavier.ts` : raccourcis (via ref à jour, écoute posée une
    fois) et touches modificatrices (Alt/Maj) ;
  - `couchesDessin.ts` (pur) : sol/grille, poignées, aperçu, rectangle, repère ;
  - `emprise.ts` (pur) : emprise du terrain ; `captureImage.ts` : export PNG ;
  - `HudCanvas.tsx` (boutons de vue, bandeaux), `FicheSurvol.tsx`,
    `EchelleBarre.tsx` (barre d'échelle à tous les paliers, `utils/echelle.ts` ;
    aussi en vue plan 3D) et `EchelleCarre.tsx` (carré de grille),
    `MenuContextuelCanvas.tsx` (branche `MenuElement` sur les actions).
- Zones permacoles : `attributs.numero_zone` ; échelle de couleurs par nature
  (`iconRegistry.ts`). Un élément peut relever de plusieurs perspectives.

### Carte 3D (`carte3d/`, Three.js / react-three-fiber)

- Relief réel (MNT IGN) + modelé des ouvrages (relief **projeté**, teinte
  déblai/remblai, bilan) ; éléments drapés (`drapage.ts`, `rendusElements.ts`
  purs ; `ElementsDrapes.tsx`).
- **Édition en 3D** (`useInteractions3D.ts`) : le pointeur est posé sur le
  relief (`pointeur3d.ts` : rayon caméra → relief, et projecteur monde → écran),
  puis la logique **2D est réutilisée telle quelle** en coordonnées de grille
  (`usePose`, `accrocher`, `hitTest`, `useActionsCanvas`,
  `MenuContextuelCanvas`, `useRaccourcisClavier`). Un appui non consommé
  (fond, Maj, molette) est laissé aux contrôles de caméra. Ne pas modifier le
  canvas 2D pour les besoins de la 3D.

### Cadre commun et thème (suite Permacopia)

Habillage partagé par tous les outils de la suite (PermaDesign, PermaGuild,
ERP…) : mixte suite bureautique en ligne (contexte, menu, autres applications)
et jeu de construction (tuiles, compteurs, fiches). À reprendre tel quel dans
les autres outils.

- `cadre/theme.css` : **jetons de design** `--pc-*` (couleurs terre / bois /
  végétal, typographie, rayons, ombres, espacements, matières `--pc-matiere-*`).
  Les anciennes variables (`--fond`, `--vert`…) y sont rebranchées. Les feuilles
  `cadre/*.css` sont importées **après** `index.css` (`main.tsx`) et le
  surchargent : préférer les jetons aux couleurs en dur.
- `cadre/BarreApplication.tsx` : barre sombre commune — menu, marque de
  l'outil, fil de contexte (`filAriane`), zone `centre` (ex. `RechercheBarre`),
  `actions` propres à l'écran, lanceur ⊞ (`LanceurApplications`), profil.
  Les modales ne doivent pas être rendues dans la barre (styles clairs sur fond
  sombre).
- `cadre/CadreApplication.tsx` : barre + menu latéral repliable (rail ↔
  libellés, `actionPrincipale`) + contenu ; registre des applications dans
  `cadre/applications.ts` (pictogrammes `IconesApplications.tsx`).
- `cadre/construction.css` (écran scénario) et `cadre/accueil.css` (accueil,
  connexion).

### Panneaux

- `ScenarioPage.tsx` orchestre : barre d'application, puis la **scène
  centrale** (`BarreRessources` en haut — compteurs d'indicateurs, déblai /
  remblai, signalements —, canvas 2D/3D, `BarreConstruction` en bas — catalogue
  en onglets de catégories et tuiles `VignetteType`) et le panneau latéral
  « fiche » (Élément / Perspectives / Signalements / Indicateurs / Notation ;
  portrait d'unité en tête de l'Élément). Le hamburger masque les panneaux et
  les barres ; l'épingle 📌 fige la vue active.
- Navigation à trois niveaux : accueil (`HomePage`, cartes de terrains ;
  vue « tous / mes / partagés » portée par l'URL `/?vue=…`, menu partagé
  `menuTerrains.tsx`) → **fiche du terrain** (`TerrainPage`, `/terrains/:id` :
  plan de délimitation coté, situation sur photo aérienne IGN + médaillon,
  informations brutes calculées par `utils/mesuresTerrain.ts` — surface,
  périmètre, altitudes, pente, exposition —, climat `GET /terrains/{id}/climat`
  (port `climat`, mock estimé), tuiles des scénarios) → édition d'un scénario.
- **Code du terrain** (`Terrain.code`, unique) : trigramme / quadrigramme façon
  ERP (TLOD), proposé d'après le nom (`services/codes.py`, pur ; doublons
  numérotés TST, TST2…) — attribué d'office à l'enregistrement s'il manque
  (`before_flush` dans `models.py`), saisissable à la création et dans les
  paramètres (`ChampCodeTerrain`, `GET /terrains/code-propose`). Affiché devant
  le nom (`LibelleTerrain`).
- En-tête (`ScenarioHeader.tsx`) dans `BarreApplication` : fil Terrains (accueil)
  › terrain (fiche ; étape `extensible` : le nom s'allonge avec la fenêtre,
  seul le code reste en fenêtre étroite) › scénario (sélecteur), recherche d'éléments (`RechercheElements` : sélection +
  recentrage), verrou d'édition, annuler / rétablir, menu « ⋯ » des actions
  rares, paramètres du terrain.

## Conventions de travail (rappel)

- **Ne commiter/pousser que si demandé.** Ne jamais pousser sans demande
  explicite. Vérifier (tsc + vitest + build + pytest) avant de conclure.
- Vérification E2E possible via le navigateur (compte démo), mais le tab piloté
  est souvent en arrière-plan → `requestAnimationFrame` en pause (les animations
  ne défilent pas dans ce contexte de test seulement).
- Domaine et code en français : suivre le style existant (nommage, densité de
  commentaires, idiomes) dans chaque fichier modifié.
