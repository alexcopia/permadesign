# Prompt — Prototype MVC PermaDesign (v0)

Ce document est un prompt d'implémentation autonome pour un premier prototype fonctionnel de PermaDesign. Il s'appuie sur `permadesign-spec.md` (spécification complète, jointe) mais en constitue une **coupe volontairement réduite** : n'implémente que ce qui est décrit ci-dessous, pas l'ensemble de la spécification jointe. La spec complète sert uniquement de référence de vocabulaire et de cohérence pour anticiper les évolutions futures, pas de liste de tâches.

## 1. Objectif

Un prototype web qui permet de :
1. Créer un **Terrain**, en pointant un lieu réel sur une carte du monde (OpenStreetMap) ou en saisissant des coordonnées GPS.
2. Créer un **Scénario** dans ce Terrain.
3. Depuis un canvas en **perspective isométrique**, poser des éléments de 4 types de catalogue, les déplacer, les renommer.
4. **Enregistrer** le scénario et le **rouvrir** plus tard en retrouvant exactement le même état.

## 2. Périmètre

### Inclus
- Terrain : création via sélecteur de carte mondiale (OpenStreetMap réel, pas mocké), avec recherche d'adresse.
- Scénario : création, liste, ouverture.
- Élément : 4 types de catalogue seulement — voir section 6.
- Canvas isométrique : placement, sélection, déplacement, édition simple de géométrie, suppression.
- Sauvegarde et rechargement de l'état complet d'un scénario.

### Explicitement exclu de ce prototype (présent dans la spec complète, pas ici)
- Flux entre éléments, rendement agricole, composition ELT, zones (permacoles ou fonctionnelles) et leur logique de chevauchement.
- Historique de géométrie (esquisse / vérifié terrain), capture terrain, écarts.
- Système d'unités impérial/métrique (métrique fixe, non configurable).
- Niveaux de détail au zoom (un seul niveau d'affichage, toujours avec sprites).
- Export ERP, référentiel de guildes, moteur de notation permacole, module de rendement.
- Panneau de calques, signalements de divergence, tableau de bord.
- Catalogue de types éditable dans l'interface.

Ne pas implémenter ces points même partiellement — les stubber générerait de la dette technique sans valeur pour ce prototype.

## 3. Stack technique

- **Backend** : FastAPI (Python).
- **Frontend** : React + `@pixi/react` (PixiJS) pour le canvas isométrique.
- **Persistance** : SQLite (fichier local), via SQLAlchemy.
- **Carte mondiale** : fond OpenStreetMap (tuiles standard) + géocodage via l'API Nominatim publique — seul appel réseau externe réel de ce prototype.

## 4. Architecture logicielle

### 4.1 Backend — ports et adaptateurs

Le backend suit une architecture à **ports et adaptateurs** (hexagonale) pour tout ce qui touche à une intégration externe, présente ou future :

- **Routes** (`api/`) : traduction HTTP uniquement — validation d'entrée via Pydantic, appel du service correspondant, mise en forme de la réponse. Aucune logique métier ici.
- **Services** (`services/`) : logique métier. Ne dépendent que de **ports** (interfaces abstraites), jamais d'une implémentation concrète (ni SQLAlchemy pour les accès externes, ni client HTTP en dur).
- **Ports** (`ports/`) : interfaces abstraites pour tout ce qui est externe ou amené à changer d'implémentation — ex. `GeocodingPort`, `EvaluationServicePort` (voir 4.4).
- **Adaptateurs** (`adapters/`) : implémentations concrètes des ports — ex. `NominatimGeocodingAdapter` (réel), `EvaluationServiceMock` (mock). Injectés au démarrage via le système de dépendances de FastAPI (`Depends`), pas instanciés en dur dans les services.

**Simplification volontaire** : pas de couche repository séparée pour Terrain, Scénario, Élément — ces entités sont internes à l'application (une base SQLite locale, pas une intégration externe), les services peuvent utiliser SQLAlchemy directement pour elles. La rigueur ports/adaptateurs est réservée à ce qui va réellement changer d'implémentation plus tard (géocodage, évaluation, futures intégrations ERP).

### 4.2 Schéma de géométrie à discriminant

Le champ `geometrie` n'est **pas** un JSON générique : c'est un schéma Pydantic à discriminant sur `primitive_geometrique`, validé strictement côté serveur plutôt que de faire confiance au frontend.

```python
class GeometriePoint(BaseModel):
    type: Literal["point"]
    x: float
    y: float

class GeometrieCercle(BaseModel):
    type: Literal["cercle"]
    centre_x: float
    centre_y: float
    rayon: float

class GeometriePolygone(BaseModel):
    type: Literal["polygone"]
    points: list[tuple[float, float]]  # minimum 3

class GeometrieLigne(BaseModel):
    type: Literal["ligne"]
    points: list[tuple[float, float]]  # minimum 2

Geometrie = Annotated[
    Union[GeometriePoint, GeometrieCercle, GeometriePolygone, GeometrieLigne],
    Field(discriminator="type")
]
```

La cohérence entre `type_catalogue` et `primitive_geometrique` (ex. un poulailler ne peut être qu'un point) est validée dans le service, pas dans le schéma d'entrée.

### 4.3 Frontend

- **État serveur** : React Query (TanStack Query) — récupération et cache des Terrains, Scénarios, Éléments depuis l'API.
- **État local/UI** : Zustand — sélection courante, état de glisser-déposer, position de caméra. Ne contient jamais l'état serveur, qui reste la source de vérité de React Query.
- **Typage partagé** : types TypeScript générés automatiquement depuis le schéma OpenAPI exposé par FastAPI (ex. via `openapi-typescript`), pas de duplication manuelle des types entre backend et frontend. Régénération à chaque changement de schéma côté API.
- **Logique de projection isométrique** : fonctions pures et testables, isolées dans un module dédié (ex. `canvas/projection.ts`), monde → écran et son inverse. Jamais dispersées dans les composants `@pixi/react`.

Découpage de dossiers indicatif :
```
frontend/
  api/          # client généré + hooks React Query
  state/        # store Zustand
  canvas/       # composants Pixi + projection.ts
  components/   # panneaux UI (toolbar, formulaires)
  types/        # types générés depuis OpenAPI
```

Ces fonctions prennent l'état de caméra (translation de pan et facteur de zoom) comme paramètre explicite, jamais lu depuis un état global implicite : mondeVersEcran(pointMonde, camera) et ecranVersMonde(pointEcran, camera). C'est cet état de caméra qui garantit que la projection inverse d'un clic reste correcte après un déplacement ou un zoom, et pas seulement caméra au repos.

### 4.4 Façade de mock (patron à établir, pas à généraliser ici)

Un seul exemple, pour poser le patron que les futures intégrations (référentiel de guildes, moteur d'évaluation, module de rendement ERP) devront reproduire — **bonus, pas un critère d'acceptation** :

```
GET /scenarios/{scenario_id}/evaluation-preview
```

Port `EvaluationServicePort` (méthode `get_preview(scenario)`), adaptateur `EvaluationServiceMock` retournant des valeurs fixes codées en dur (ex. `{"financier": 1200, "ecologique": "B", "autonomie": 0.4}`). La route et le service ne doivent jamais accéder directement aux valeurs mockées, seulement à travers le port, pour que le remplacement futur par un vrai appel HTTP se fasse sans toucher au reste du code.

## 5. Modèle de données (réduit)

**Terrain**

| Champ | Type |
|---|---|
| `id` | identifiant |
| `nom` | texte |
| `ancrage_lat`, `ancrage_lon` | flottants, obligatoires |
| `taille_cellule_m` | flottant, valeur par défaut fixe (0.4), non modifiable dans l'interface pour ce prototype |

**Scénario**

| Champ | Type |
|---|---|
| `id` | identifiant |
| `terrain_id` | référence vers Terrain |
| `nom` | texte |

**Élément**

| Champ | Type |
|---|---|
| `id` | identifiant |
| `scenario_id` | référence vers Scénario |
| `type_catalogue` | `guilde` \| `mare` \| `poulailler` \| `chemin` |
| `primitive_geometrique` | `point` \| `cercle` \| `polygone` \| `ligne` — doit respecter l'ensemble autorisé du type (section 6) |
| `geometrie` | schéma à discriminant selon la primitive (4.2), coordonnées en repère de grille locale du Terrain, pas en GPS direct |
| `nom` | texte libre, optionnel |

Pas de champ `attributs` JSONB détaillé, pas d'`historique_geometrie`, pas de `categorie_erp`, pas de `reference_externe` dans ce prototype — tous présents dans la spec complète, tous hors périmètre ici.

## 6. Catalogue (réduit à 4 entrées)

Suffisant pour couvrir les 4 primitives géométriques de la spec complète :

| Type catalogue | Primitives autorisées | Icône |
|---|---|---|
| Guilde | point, cercle, polygone (au choix à la pose) | icône placeholder simple (ex. cercle vert plein) |
| Mare | cercle | icône placeholder simple (ex. goutte bleue) |
| Poulailler | point | icône placeholder simple (ex. carré marron) |
| Chemin | ligne | icône placeholder simple (ex. trait pointillé) |

Icônes : formes géométriques simples en aplat de couleur, pas d'illustration détaillée — remplaçables plus tard sans changement de code (référencées par un identifiant de type, pas encodées en dur dans les composants).

## 7. Contrat d'API

```
POST   /terrains                          { nom, ancrage_lat, ancrage_lon }
GET    /terrains
GET    /terrains/{terrain_id}
GET    /geocode?q={texte}                 -> proxy vers Nominatim, retourne une liste de résultats {nom, lat, lon}

POST   /terrains/{terrain_id}/scenarios   { nom }
GET    /terrains/{terrain_id}/scenarios
GET    /scenarios/{scenario_id}           -> inclut la liste de ses éléments

POST   /scenarios/{scenario_id}/elements  { type_catalogue, primitive_geometrique, geometrie, nom }
PUT    /elements/{element_id}             { geometrie?, nom? }
DELETE /elements/{element_id}

GET    /scenarios/{scenario_id}/evaluation-preview   -> bonus, voir 4.4
```

## 8. Rendu isométrique — rappels minimaux

- Le modèle géométrique reste stocké en coordonnées 2D à plat (grille locale) ; l'isométrie n'est qu'une projection appliquée au rendu.
- Tri en profondeur (depth sorting) des éléments à l'écran selon leur position dans le monde.
- Les clics sur le canvas doivent repasser par la projection inverse (4.3) pour retrouver la position réelle avant d'écrire en base.
- **Pan et zoom** disponibles sur le canvas (déplacement à la souris/tactile, molette pour zoomer) — pas de paliers de niveau de détail (hors périmètre, section 2), juste une caméra mobile sur une scène toujours affichée au même niveau de détail.
- Palette : tons verts et neutres naturels (blanc cassé, beige, gris chaud), sans dégradé de teinte multiple (contrainte d'accessibilité daltonisme, voir spec complète section 13.4) — non critique pour ce prototype réduit sans zones, mais à respecter dans le choix des couleurs par défaut des 4 icônes.

## 9. Données de démonstration

Au premier démarrage, l'application doit être **préchargée** avec :
- un Terrain de démonstration (ancrage GPS réel, ex. le tiers-lieu de Segré ou tout point plausible),
- un Scénario dans ce Terrain,
- quelques éléments déjà posés couvrant les 4 types de catalogue et si possible les 3 primitives de la guilde,

afin de vérifier immédiatement le rendu sans repasser par le flux de création complet à chaque test. Ce seed doit s'exécuter automatiquement (ex. au premier lancement si la base est vide), pas comme une étape manuelle séparée à lancer soi-même.

## 10. Tests automatisés minimaux

Périmètre volontairement restreint, pas de couverture exhaustive :
- **Validation de géométrie** : tests unitaires du schéma à discriminant (4.2) — accepte les formes valides par primitive, rejette les formes invalides (ex. polygone à 2 points, cercle sans rayon).
- **Projection isométrique** : tests unitaires des fonctions pures monde → écran et écran → monde (4.3) — vérifient qu'une conversion aller-retour redonne la position d'origine. Le test aller-retour doit être exécuté sur au moins un état de caméra non trivial (pan et zoom tous deux différents de leur valeur au repos), pas uniquement sur la caméra à l'origine sans zoom — c'est précisément l'état par défaut qui masque une projection incorrecte.

Pas de tests end-to-end, pas de tests d'interface, pas de couverture des routes API — hors périmètre pour ce prototype.

## 11. Contraintes d'exécution et garde-fous

- **Nominatim** : respecter la politique d'usage du service (en-tête `User-Agent` personnalisé identifiant l'application, une requête par seconde maximum). Sans ça, le service bloque les requêtes et la seule intégration réelle du prototype cesse de fonctionner silencieusement.
- **Ne pas ajouter** : authentification utilisateur, conteneurisation Docker, pipeline d'intégration continue, configuration de déploiement. Aucun de ces éléments n'a de valeur pour un prototype local à faire tourner une fois.
- **Vérification autonome avant de considérer la tâche terminée** : démarrer effectivement les deux serveurs (backend et frontend) et exécuter les critères d'acceptation (section 12), au moins via des appels API directs pour le backend, avant de livrer — pas de code jamais exécuté.
- **Documentation minimale** : un `README.md` avec les commandes d'installation et de lancement (backend et frontend séparément), suffisant pour qu'un tiers fasse tourner le prototype sans deviner.

## 12. Critères d'acceptation

1. Au premier lancement, l'application affiche déjà le Terrain et le Scénario de démonstration avec leurs éléments (section 9).
2. Depuis l'écran d'accueil, l'utilisateur peut chercher un lieu par adresse ou cliquer sur la carte mondiale, et créer un nouveau Terrain avec ce point d'ancrage.
3. L'utilisateur peut créer un Scénario dans ce Terrain et y accéder.
4. Dans le canvas isométrique, l'utilisateur peut se déplacer (pan) et zoomer, et poser au moins un élément de chacun des 4 types du catalogue, y compris une guilde posée successivement en point, en cercle et en polygone.
5. L'utilisateur peut sélectionner un élément posé, le déplacer, et le supprimer.
6. L'utilisateur peut enregistrer le scénario, recharger la page (ou rouvrir le scénario depuis la liste), et retrouver tous les éléments à l'identique, même position, même type, même primitive.
