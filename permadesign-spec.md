# PermaDesign — Spécification technique (document de travail)

Statut : document consolidé à partir d'une session de spécification. Couvre le modèle de données et les contrats d'intégration. L'UX reste à traiter (voir section Points ouverts).

## 1. Positionnement

PermaDesign est le troisième produit d'un triptyque logiciel bâti sur la méthodologie permacole de l'auteur :

- **ERP habitat** : plateforme professionnelle de gestion de projet d'habitat permacole (conception, analyse, construction/fabrication, livraison, maintenance). Pivot de l'écosystème, maître du processus et base documentaire des livrables, à la façon d'une plateforme BIM (10.1).
- **PermaGuild** : application mobile de terrain, géoréférencée, gestion de guildes.
- **PermaDesign** : outil de conception, interface web à l'ergonomie simple et ludique (inspiration city-builder / jeu de simulation), permettant de dessiner un aménagement permacole sur une carte.

PermaDesign n'est pas un outil de CAO ni de BIM. Les bâtiments ne sont pas modélisés ni visualisés en 3D dans l'outil : ils sont représentés par une empreinte simplifiée (esquisse) et pointent vers un objet ERP qui, lui, porte le lien vers le modèle détaillé (IFC, SketchUp, etc.) et le cycle de vie complet de l'objet.

PermaDesign se branche sur des API externes pour ses fonctionnalités avancées : référentiel de guildes, moteur de règles d'évaluation (notation par ombelles/pétales).

**Rôle fonctionnel** : produire une esquisse suffisamment informative pour évaluer en temps quasi réel un projet — financièrement, écologiquement, en autonomie, en temps de travail/entretien, en rendement — afin d'aider à une décision initiale. Le détail de conception fine, de fabrication, de construction, de livraison et de maintenance est géré par l'ERP.

## 2. Cartographie et topographie

- Relief réel intégré via le port d'altimétrie (IGN LiDAR HD / RGE ALTI, mock pour les tests) : MNT du terrain, préexistant ; modelé des ouvrages en 6.5.
- MVP : carte plate avec un repère GPS (point d'ancrage, échelle, éventuellement rotation). Suffisant pour valider l'ergonomie et le moteur d'évaluation.
- Parcelles cadastrales (DGFiP / IGN, France) : calque facultatif, d'opacité réglable, par-dessus le fond des cartes de situation, le plan, la 3D et l'éditeur de limites. Repère visuel indicatif, sans valeur de limite de propriété ; il n'est ni enregistré ni pris en compte dans l'évaluation.
- L'import de données topographiques réelles (IGN : RGE ALTI pour l'altimétrie, BD ORTHO pour l'imagerie, cadastre pour les parcelles) est un domaine technique distinct. Recommandation : traiter cela comme un service séparé de fourniture de fond de carte, consommé par PermaDesign via une interface abstraite, plutôt que de l'intégrer nativement. Permet de changer de fournisseur sans toucher au cœur applicatif.

## 3. Modèle géométrique

### 3.1 Primitives

Quatre primitives géométriques :

1. **Polygone libre** (vecteur)
2. **Point** (position sur grille, avec orientation optionnelle)
3. **Cercle / ellipse** (forme paramétrique simple, rayon ajustable)
4. **Ligne** — éditée en mode courbe (spline/Bézier) ou angulaire (segments), selon le besoin. La courbe est une commodité d'édition ; pour tout calcul géométrique (longueur, appartenance à une zone, croisement), la ligne est échantillonnée en polyligne dense. *Point ouvert : faut-il conserver aussi les points de contrôle de la courbe d'origine, ou uniquement la polyligne échantillonnée ?*

La primitive rectangle orienté n'a pas été retenue séparément. Tout élément non ponctuel, non circulaire et non linéaire passe en polygone libre (ex. serre, pergola).

### 3.2 Coordonnées

Système à deux niveaux :

- **Coordonnées de grille locale** : utilisées pour le rendu et l'interaction (drag & drop, snapping).
- **Transformation grille → GPS** : portée par l'entité Terrain (point d'ancrage GPS, échelle mètres/cellule, rotation optionnelle), permettant de convertir toute position en coordonnées géographiques réelles. Nécessaire pour l'interopérabilité avec PermaGuild (géoréférencement réel de terrain).

La résolution de grille est paramétrable par projet (ou dépendante du niveau de zoom), pas une constante universelle — un tiers-lieu de 320 ha et un jardin de 500 m² n'ont pas la même granularité utile.

### 3.3 Rattachement primitive ↔ type d'élément

Le type catalogue détermine un **ensemble de primitives autorisées** (parfois un seul choix, parfois plusieurs) :

| Type catalogue | Primitives autorisées |
|---|---|
| Zone permacole (numérotée) | Polygone (toujours) |
| Zone fonctionnelle (libre) | Polygone (toujours) |
| Guilde | Point, cercle/ellipse, ou polygone (choix libre de l'utilisateur, esquisse évolutive) |
| Mare | Cercle/ellipse (par défaut) |
| Chemin | Ligne |
| Poulailler | Point |
| Récupérateur d'eau | Point |
| Serre | Polygone libre |
| Pergola | Polygone libre |

Le catalogue complet des types et de leurs attributs est traité en section 5.

## 4. Catégorisation ERP (GLD / WRK / CMP / ELT / GNR)

Taxonomie existante côté backend ERP, orthogonale au type catalogue et à la primitive géométrique :

- **GLD** — créations vivantes (permaculture)
- **WRK** — créations bâties
- **CMP** — composants préexistants, non modifiés
- **ELT** — nœud composite, regroupe d'autres éléments (GLD/WRK/CMP/GNR, y compris ELT imbriqué)
- **GNR** — élément générique : pas d'objet de suivi de cycle de vie côté ERP, mais peut être modélisé géométriquement côté PermaDesign sans restriction de primitive (le « pas d'objet » concerne uniquement le suivi ERP, pas la représentation spatiale)

**Défauts à retenir** :

- Les **éléments naturels du terrain** (source, ruisseau, relief : ligne de niveau, zone pentue, flèche de pente) sont **CMP** par défaut : ils préexistent au design.
- Les **zones** (permacoles et fonctionnelles) sont toujours **GNR**. Ce sont des repères, pas des éléments (5.3) : leur catégorie n'est ni modifiable, ni affichée dans la fiche Élément.

La catégorie ERP est un **attribut par instance** d'élément placé, avec une valeur par défaut suggérée selon le type catalogue mais modifiable (sauf pour les zones). Exemple : une mare préexistante est CMP, une mare à creuser est WRK — le type catalogue « mare » ne détermine pas la catégorie à lui seul.

## 5. Catalogue de types d'éléments

Le catalogue est le référentiel des types que l'utilisateur peut choisir en plaçant un élément (mare, chemin, poulailler, guilde, zone, etc.). C'est une définition générique de type, distincte des éléments réellement placés dans un scénario (voir section 6).

### 5.1 Modélisation technique des attributs

- Les attributs propres à chaque type sont stockés en **JSONB dans PostgreSQL**, pas dans une base documentaire séparée : chaque type définit un schéma d'attributs, chaque élément placé stocke un objet JSON conforme à ce schéma, tout en restant dans la même base relationnelle que le reste du système.
- **Types de données standards** pour les attributs :
  - `texte`
  - `nombre` (avec unité optionnelle attachée — un nombre seul est ambigu pour une profondeur, une capacité, etc.)
  - `booléen`
  - `liste de choix` (énumération fermée)
  - `référence` (pointeur vers une compétence ou un produit externe, plutôt que duplication)
- **Socle commun retenu par défaut** (aucune préférence exprimée sur ce point, position par défaut de l'architecte, réversible) : chaque élément porte un socle d'attributs descriptifs communs (nom, description libre, etc.), complété par les attributs spécifiques à son type.
- Les attributs sont des **faits descriptifs intrinsèques**, indépendants de tout modèle d'évaluation (voir section 11) — chaque modèle d'évaluation déclare séparément quels attributs il consomme, avec gestion explicite des attributs manquants plutôt qu'un échec silencieux.
- Chaque type de catalogue porte un drapeau **`cultivable`** (booléen). Un type marqué cultivable (guilde, et potentiellement un potager modélisé en ELT ou un futur type verger) active la capacité d'estimation de rendement décrite en 6.4, sans que cette liste de types soit codée en dur dans le modèle.

### 5.2 Catégories de menu

Les catégories de menu (Eau, Structures légères, etc.) sont un regroupement d'affichage, en relation **plusieurs-à-plusieurs** avec les types catalogue — un type peut apparaître dans plusieurs catégories (ex. la haie brise-vent dans « Clôtures et limites » et « Végétal », le poulailler dans « Structures légères » et « Élevage »). C'est une simple table de liaison, sans conflit avec le reste du modèle (primitives, catégorie ERP et attributs restent portés par le type, pas par la catégorie).

| Catégorie de menu | Éléments qui rentrent dedans | Éléments par défaut MVP |
|---|---|---|
| Eau | Mare, bassin de rétention, noue, baissière, citerne, récupérateur d'eau, puits, fossé de drainage, irrigation goutte-à-goutte | Mare, récupérateur d'eau |
| Structures légères | Serre, pergola, poulailler, abri à outils, composteur, tunnel maraîcher, cabane, atelier extérieur | Serre, pergola, poulailler |
| Circulation | Chemin, allée, escalier extérieur, portail, passerelle | Chemin |
| Végétal | Guilde, arbre isolé, haie fruitière, forêt-jardin, verger, planche de potager, prairie fleurie | Guilde |
| Élevage | Poulailler, ruche, clapier, bergerie, mare à canards | Poulailler |
| Clôtures et limites | Clôture, haie brise-vent, mur de pierre, portail | Aucun au MVP |
| Énergie | Panneau solaire, éolienne, méthaniseur | Aucun au MVP |
| Zone | Zone permacole (numérotée), zone fonctionnelle (libre) | Zone permacole, zone fonctionnelle |

*Catalogue à considérer comme une première bibliothèque de départ, complétée au fil des designs réels plutôt que figée d'avance.*

### 5.3 Zonage permacole (0 à 5)

Deux types distincts au sein de la catégorie Zone :

- **Zone permacole numérotée** : porte un attribut numéro de zone (0 à 5). Les valeurs décimales sont acceptées comme zones de transition légitimes (ex. 1,5), pas d'arrondi systématique. Elle porte aussi, au choix, son **type principal de couverture du sol** (chaque ligne de la liste s'explique au survol) :

  | Couverture | Recouvre |
  | --- | --- |
  | Boisé | Bois et forêt |
  | Prairie | Prairie, pâturage |
  | Autres cultures | Céréales, semis dense, engrais verts |
  | Cultures sarclées | Cultures en rangs espacés, non paillés |
  | Semi-perméable | Chemin en graviers, terre battue, pavés drainants, dalle gazon |
  | Imperméable | Toiture, béton, enrobé, roche affleurante |

  Elle fixe la part de la pluie qui ruisselle vers les baissières (6.7), selon la surface qu'elle occupe dans leur bassin. Dans des zones qui se recouvrent, la plus petite l'emporte.
- **Zone fonctionnelle libre** : délimitation d'usage sans numérotation (ex. zone humide, zone d'ombre), peut se superposer librement avec les zones permacoles ou entre elles.
- **Zone de sol** : texture, profondeur exploitable et vitesse d'infiltration d'une partie du terrain. Le sol n'est pas un choix de conception :
  - elle appartient au **Terrain** (9), commune à tous ses scénarios, et seul le **propriétaire du terrain** la crée, la modifie ou la supprime, comme la fiche Sol (11.4) ;
  - hors de toute zone de sol, c'est le sol de la fiche du terrain ; une poche dans une autre zone l'emporte (la plus petite), pour les seules valeurs qu'elle renseigne ;
  - elle détermine le ruissellement et l'infiltration des baissières (6.7), n'entre pas dans l'évaluation, et figure dans les versions des scénarios ;
  - un **calque** « Sols » (2D, 3D), masqué par défaut, les montre ensemble ; il s'affiche de lui-même quand on en dessine ou en sélectionne une.

**Les zones ne sont pas des éléments du design** : ce sont des repères pour lire le terrain (charge de travail, placement des éléments). Leur surface est un indicateur propre, transmis à l'évaluation (`est_zone`), mais elle ne s'additionne jamais à la surface des éléments qu'elles recouvrent (surface totale, ratios).

**Chevauchement entre zones permacoles numérotées** : signalé par un avertissement non bloquant (cohérent avec le principe de détection de divergence retenu ailleurs dans le modèle, jamais de blocage dur de l'interaction), un par couple de zones. Le signalement propose la ou les solutions qui conviennent aux zones telles qu'elles sont alors ; toutes **découpent géométriquement** les zones, de sorte que le chevauchement soit réellement résolu :

- une zone **à l'intérieur** d'une autre : **soustraire** la petite de la grande (différence ensembliste). La petite ne change pas ; la grande perd, comme sous un masque, la partie recouverte (surface, appartenance, couverture du sol et clic compris) ;
- un chevauchement **partiel**, au choix :
  - **zone intermédiaire** couvrant l'intersection, au numéro moyen des deux zones (valeur décimale possible) ;
  - **aboutement** : chaque zone perd la moitié du chevauchement, de son côté ; elles se touchent sans se recouvrir. Impossible quand deux zones se croisent de part en part, ce qui les couperait en morceaux.

La partie soustraite se déplace avec sa zone. Si la petite zone est déplacée ou supprimée, elle reste en place : la fiche de la grande permet de la **restituer**, et soustraire à nouveau l'ajuste à la petite zone. Une partie soustraite qui n'est plus entièrement dans sa zone est restituée.

*Point ouvert (UX) : un accrochage du tracé en cours aux contours des zones déjà présentes, pour éviter le chevauchement dès la saisie, est une aide de dessin à spécifier lors du chantier UX — elle réduit la fréquence du problème sans dispenser du mécanisme de résolution ci-dessus, qui reste nécessaire (ex. après déplacement d'une zone existante).*

### 5.4 Catalogue produit et référentiel de compétences

Deux référentiels distincts, à vocation commerciale et pédagogique, qui **vivent côté ERP** : PermaDesign ne stocke qu'une référence (identifiant) vers l'entrée produit et vers la ou les compétences associées à chaque type d'élément, sur le même principe que la référence externe déjà retenue pour les objets de conception détaillée (section 10.4).

- **Catalogue produit** : usage commercial (vente).
- **Référentiel de compétences** : double usage — alimente la notation du design (une compétence rare ou complexe peut peser sur l'autonomie ou la faisabilité) et permet de proposer des capsules de formation associées à un type d'élément.

## 6. Entité Élément

Schéma de l'entité de base représentant tout élément placé dans un scénario :

| Champ | Description |
|---|---|
| `id` | Identifiant unique |
| `type_catalogue` | mare, chemin, poulailler, serre, pergola, récupérateur d'eau, guilde, zone permacole, zone fonctionnelle, etc. (catalogue extensible, voir section 5) |
| `categorie_erp` | GLD \| WRK \| CMP \| ELT \| GNR — défaut suggéré par `type_catalogue`, modifiable par instance |
| `primitive_geometrique` | Choisie parmi l'ensemble autorisé pour le `type_catalogue` |
| `attributs` | Objet JSONB conforme au schéma d'attributs du `type_catalogue` (voir 5.1) |
| `parent_id` | Optionnel — rattachement à un nœud ELT parent (structure en arbre) |
| `historique_geometrie` | Liste de snapshots `{stade, géométrie, timestamp, source}` — mécanisme générique à tout type d'élément dès le MVP |
| `zone_permacole_id` | Référence unique vers la zone permacole numérotée qui contient l'élément — voir 6.1 |
| `zones_fonctionnelles_ids` | Liste de références vers les zones fonctionnelles libres qui contiennent l'élément (peut en contenir plusieurs simultanément) — voir 6.1 |
| `visible` | Booléen — contrôle utilisateur, indépendant du parent (pas de cascade) |
| `reference_externe` | Identifiant d'objet ERP, optionnel, vide tant qu'aucune livraison/liaison n'a eu lieu. Ne pointe jamais directement vers un fichier ou système technique externe (IFC, SketchUp) — voir section 10.4 |
| `reference_produit` | Optionnel — identifiant vers le catalogue produit côté ERP (voir 5.4) |
| `references_competences` | Optionnel — liste d'identifiants vers le référentiel de compétences côté ERP (voir 5.4) |
| `historique_rendement` | Optionnel, actif si le `type_catalogue` est marqué cultivable — liste de snapshots d'estimation de rendement, voir 6.4 |

### 6.1 Appartenance à une zone

Calculée automatiquement par confinement spatial du point de référence de l'élément, **selon deux axes indépendants** : appartenance à une zone permacole numérotée (`zone_permacole_id`, singulière — les zones permacoles ne se chevauchent pas, voir 5.3) et appartenance à une ou plusieurs zones fonctionnelles libres (`zones_fonctionnelles_ids`, liste — les zones fonctionnelles peuvent se superposer entre elles et avec les zones permacoles).

En cas de divergence entre une nouvelle géométrie (ex. après capture terrain) et la zone actuellement assignée sur l'un ou l'autre axe, le système **signale la divergence et propose** à l'utilisateur de changer l'élément de zone ou de modifier la zone — pas de recalcul silencieux, pas de gel définitif non plus.

### 6.2 Historique de géométrie et écart

Mécanisme générique (tous types d'éléments) de suivi de l'évolution de la géométrie d'un élément à travers des stades :

- Stades a minima : **esquisse** (positionnement approximatif en phase de design) et **vérifié terrain** (capture réelle, ex. via PermaGuild). Extensible à d'autres stades futurs (ex. *réalisé*/as-built après construction) sans refonte de schéma.
- Les deux versions sont **conservées**, jamais écrasées.
- **Calcul d'écart** entre deux stades, dépendant de la primitive :
  - Point : distance simple entre les deux positions.
  - Cercle/ellipse : déplacement du centre + variation de rayon/aire.
  - Polygone : déplacement du centroïde + différence d'aire + taux de recouvrement (proposition par défaut, à valider avec le moteur d'évaluation).

### 6.3 Capture terrain

- Positionnement initial approximatif dans PermaDesign, puis capture réelle sur site via PermaGuild ou une application dédiée. *Point ouvert : PermaGuild existant vs quatrième application — à trancher plus tard.*
- Disponible librement sur n'importe quel scénario, sans restriction de statut (cohérent avec l'absence de statut de scénario, voir section 9).
- Précision GPS smartphone (de l'ordre de quelques mètres, dégradée en sous-couvert végétal) **acceptée comme suffisante** pour le principe d'esquisse évolutive. Pas de méthode de mesure complémentaire (RTK, triangulation) prévue au départ.

### 6.4 Estimation de rendement

Pour tout élément dont le `type_catalogue` est marqué cultivable (guilde, potager, etc.), un rendement agricole peut être estimé et enregistré, sur le même principe de snapshot horodaté que l'historique de géométrie (6.2), avec une exigence de traçabilité de la méthode de calcul.

| Champ du snapshot | Description |
|---|---|
| `valeur` | Nombre avec unité (ex. kg/m²/an, kg/an) |
| `methode` | `manuel` \| `api` |
| `parametres_utilises` | Paramètres effectivement pris en compte : surface, pratique culturale, plante/guilde, climat, coordonnées, pédologie (Unité Typologique de Sol), selon ce qui a été fourni ou déduit |
| `projet_id_reference` | Optionnel — si l'API a déduit tout ou partie des paramètres à partir du projet plutôt que de recevoir des valeurs explicites (voir 11.4) |
| `timestamp` | Horodatage de l'estimation |

Une estimation manuelle est explicitement marquée comme telle dans `methode`, jamais confondue avec une estimation calculée.

### 6.5 Modelé du terrain (déblai / remblai)

- **Relief initial = préexistant (CMP).** Le MNT importé (section 2) appartient au Terrain, est commun à tous ses scénarios et n'est **jamais modifié** par le design.
- **Les ouvrages qui creusent ou remblaient sont des WRK** : mare, fossé, noue, canal, baissière et **terrassement** (plateforme aplanie : déblai et/ou remblai). Chacun produit un **modelé** propre au scénario, c'est-à-dire un écart d'altitude Δz sur son emprise et ses talus. Le **relief projeté** du scénario vaut relief initial + Σ Δz.
- **Volumes en place** (compactés, ceux du terrain, sans coefficient de foisonnement) : déblai et remblai par ouvrage, plus un bilan du scénario (solde > 0 : terre excédentaire).
- **Composition** : les terrassements d'abord, puis les creusements. Chaque ouvrage part de la surface laissée par les précédents (une mare creusée dans une plateforme part de la cote de la plateforme).
- **Profils**, avec des valeurs par défaut quand les attributs manquent :
  - fossé : trapèze ;
  - noue : parabole ;
  - canal : trapèze à fond large ;
  - mare : berges 1V/3H jusqu'à la profondeur ;
  - **baissière** : creusement parabolique, plus un **bourrelet aval** (tertre) fait de la terre extraite (déblai ≈ remblai), à la hauteur voulue ; il s'interrompt au trop-plein et ferme l'autre bout ;
  - **terrassement** : plateforme à `altitude_cible_m`, raccordée par des talus de pente `pente_talus` (H/V, 1,5 par défaut). **Sans cote saisie, la cote est calculée pour équilibrer déblai et remblai.**
- Le modelé est une donnée dérivée, persistée et recalculée quand les ouvrages ou le relief initial changent ; seuls sont repris les ouvrages touchés par le changement, à résultat identique à un calcul complet. Les volumes accompagnent l'élément (sortie API, livraison à l'ERP).

### 6.6 Baissières

**Deux façons de les poser**, au choix depuis la tuile « Baissière » : **à la main**, ou en dessinant une **zone** dont le logiciel trace les baissières.

- **Tracé automatique** : lignes courbes qui suivent les lignes de niveau du sol (relief initial lissé + terrassements), sans traverser les ouvrages, mares et bâtiments. L'espacement découle de la pente médiane de la zone — 20 m en pente faible (2 % et moins), 5 m à partir de 15 %, proportionnel entre les deux — et se règle par le **dénivelé moyen entre deux baissières**. Une baissière mesure au moins 4 à 20 m, selon la taille de la zone. Sans relief : parallèles, tous les 12 m (modifiable). Pente vers le trop-plein facultative ; de niveau par défaut. En pente, une baissière ne descend pas de plus de la moitié du dénivelé : plus longue, elle est coupée en tronçons.
- **Aucune pente inversée au tracé** : il lit exactement le sol sur lequel portent les alertes (nœuds de 1 m, quel que soit le pas du relief importé), se contrôle avec la même règle, et ôte les passages où l'eau ne pourrait pas couler. La fidélité au terrain réel reste celle du relief importé, dont le pas grandit avec le terrain (8 m vers 3 000 ha).
- **Grands terrains** : la zone se dessine à tous les zooms (12.7). Éprouvé sur 80 ha (443 baissières) ; au plus 600 baissières par zone et 300 niveaux, au-delà il faut augmenter le dénivelé ; zone d'environ 12 km² au plus (rectangle qui l'entoure).
- Changer le dénivelé, l'espacement ou la pente **retrace** les baissières ; changer les dimensions de la zone les met à jour sans les retracer (sauf celles qui en ont reçu d'autres à la main).
- Chaque baissière reste modifiable à la main. **Régénérer** (fiche ou clic droit sur la zone ou une de ses baissières) les remplace toutes, après confirmation si certaines ont été retouchées ; Ctrl+Z rend les précédentes. Déplacer ou remodeler la zone ne retrace rien : régénérer.
- Supprimer la zone supprime ses baissières (annulable d'un seul Ctrl+Z).
- **Calcul en cours** : dès qu'il dépasse une demi-seconde, un bandeau en bas de la carte (2D et 3D) dit ce qui se calcule, sur quelle surface, et compte en direct les baissières tracées, puis les ouvrages dont le terrassement est calculé (barre de progression). Dans la fiche, le champ modifié garde la nouvelle valeur, grisé avec la mention « en cours de calcul… », jusqu'à la fin du recalcul ; pendant un retracé, tous les champs de la zone et de ses baissières le sont.

**Dimensions** : largeur (0,6 à 1,5 m), profondeur (0,3 à 0,5 m) — par défaut selon la taille du terrain, de 1 000 m² à 1 ha —, hauteur du bourrelet (par défaut la profondeur), largeur du trop-plein (1 m).

**Trop-plein** : point de sortie, à l'extrémité A ou B. Les baissières automatiques l'alternent d'un niveau à l'autre (**cascade alternée**), et s'arrêtent si possible au-dessus de la suivante. Le plan montre le chemin de l'eau jusqu'à elle.

**Repères de piquetage** : `BSn` (baissière), `KPn` (point clé : là où elle rentre le plus vers l'amont), `KL(2n−1)` et `KL(2n)` (extrémités A et B). Numéro unique dans le scénario. Le plan n'affiche un repère que si la baissière est assez grande à l'écran ; au palier le plus éloigné, seulement `BSn`.

**Alertes** : un triangle signale chaque portion où le sol remonte de plus de 5 cm dans le sens de l'eau. Masquables par le bouton « Alertes » des vues 2D et 3D. Sans relief importé, aucune alerte. Elles remontent aussi dans les signalements, regroupées par zone (12.6). La fiche constate la pente (« De niveau », « Pente de x % ») ; l'ancienne case « Sur courbe de niveau », sans effet, est supprimée.

### 6.7 Dimensionnement hydraulique des baissières

`GET /scenarios/{id}/hydraulique` ; section « Eau de pluie » de la fiche (baissière et zone). **Estimations de pré-dimensionnement**, recalculées à chaque lecture, jamais enregistrées. Chaque hypothèse est estimée, et modifiable sur la baissière ou, à défaut, pour toute sa zone.

| Grandeur | Calcul |
| --- | --- |
| Surface d'alimentation | Écoulement au plus pentu sur le relief : ce qui arrive à la baissière avant toute autre baissière ou ouvrage ; signalée si elle dépasse le relief étudié (sur un terrain de plus de 9 km², les environs des baissières, 500 m au moins, pour garder des mailles de 3 m). Sans relief : longueur × espacement. |
| Type de sol du bassin | Sableux, crayeux, limono-argileux ou argileux compact, d'après la texture des zones de sol (5.3), chacune pour sa part de la surface d'alimentation ; ailleurs, celle de la fiche du terrain (11.4). Sans relief : ce que la baissière traverse. Un type saisi sur la baissière ou sa zone vaut pour tout le bassin. |
| Vitesse d'infiltration | Sous la baissière, en moyenne sur sa longueur : mesurée dans la zone de sol, sinon type d'après sa texture ; ailleurs, d'après la fiche du terrain |
| Couverture du sol du bassin | Celle des zones permacoles (5.3), chacune pour sa part de la surface d'alimentation ; **prairie** ailleurs, signalée « supposé ». Sans relief : ce que la baissière traverse. Une couverture saisie sur la baissière ou sa zone vaut pour tout le bassin. |
| Coefficient de ruissellement décennal | Moyenne pondérée par la surface de chaque couple couverture × sol (tableau ci-dessous), selon la pente. Crayeux, absent des sources : moyenne du sable et du limon. |
| Coefficient centennal | `C = 0,8 (1 − P0 / P100)`, `P0 = (1 − C10 / 0,8) P10` (Sétra) |
| Temps de concentration | Cemagref, Giandotti, Kirpich, Mockus, Passini, Turazza ou Ventura. D'office : Kirpich jusqu'à 1 km² dès 3 % de pente, sinon Cemagref ; Giandotti, Ventura puis Passini au-delà. 6 min au moins. |
| Pluie décennale | Montana `i = a·t^(−b)`, coefficients régionaux de l'instruction technique de 1977 (I, II, III), ou ceux de la station Météo-France saisis à la main |
| Pluie centennale | 1,5 × la décennale, ou coefficients saisis |
| Périodes sèche et humide | Trois mois de suite les moins, les plus arrosés, d'après les pluies mensuelles moyennes du terrain (11.4). Averse courante (0,6 × la décennale), pondérée par la pluie de la saison ; ruissellement réduit de moitié en période sèche, sauf sur l'imperméable (**convention de l'outil**). |
| Débit de pointe | Méthode rationnelle, pluie tombée dans la baissière comprise. Au-delà de 1 km² d'alimentation, la fiche prévient que le débit est surestimé (hors du domaine de la formule). |
| Volumes ruisselés (10 et 100 ans) | Pour une averse de 2 h par défaut |
| Volume retenu | Section parabolique sous le seuil du trop-plein, en suivant le terrain |
| Débordement | Ruisselé + reçu d'amont − infiltré pendant l'averse − retenu ; passe à la baissière suivante de la cascade |
| Trop-plein conseillé | Seuil épais, débit centennal de la cascade, 15 cm d'eau au plus (ou la moitié du bourrelet) |

**Ruissellement décennal par couverture** (pentes < 5 %, < 10 %, au-delà ; ordres de grandeur) :

| Couverture | Sableux | Limono-argileux | Argileux compact | Source |
| --- | --- | --- | --- | --- |
| Boisé | 0,10 / 0,25 / 0,30 | 0,30 / 0,35 / 0,50 | 0,40 / 0,50 / 0,60 | [Sétra 2006](https://piles.cerema.fr/IMG/pdf/setra_guide_technique_assainissement_routier_2006_cle04a7e3.pdf), tableau 1, « bois » |
| Prairie | 0,10 / 0,15 / 0,22 | 0,30 / 0,36 / 0,42 | 0,40 / 0,55 / 0,60 | Idem, « pâturage » |
| Autres cultures | 0,21 / 0,28 / 0,36 | 0,35 / 0,42 / 0,50 | 0,42 / 0,55 / 0,60 | **Déduit** : 0,7 × les cultures sarclées, rapport moyen des coefficients de l'[AREAS](https://www.areas-asso.fr/wp-content/uploads/2023/09/presentation-risq1-01-06-2023.pdf) en Seine-Maritime ; jamais moins que la prairie |
| Cultures sarclées | 0,30 / 0,40 / 0,52 | 0,50 / 0,60 / 0,72 | 0,60 / 0,70 / 0,82 | Sétra, « culture » |
| Semi-perméable | 0,50 | 0,50 | 0,50 / 0,55 / 0,60 | Sétra (grave non traitée) et [guide wallon 2017](https://cpdt.wallonie.be/wp-content/uploads/2023/06/guide-technique-eaux-pluviales1.pdf) (terre battue) : 0,5 ; jamais moins que la prairie. Le guide wallon va de 0,4 (dalle gazon) à 0,7 (pavés drainants) |
| Imperméable | 1 | 1 | 1 | Sétra, parties revêtues |

La formule de Mockus emploie les « curve numbers » du [TR-55](https://ehs.umich.edu/wp-content/uploads/2017/01/TR-55_curve_numbers.pdf) (USDA, 1986), pondérés de même.

Sur de petites surfaces, toutes les formules donnent moins de 6 min : le choix de la formule ne change alors rien au débit.

## 7. Flux entre éléments

Un flux est une relation orientée d'échange entre deux éléments (au sens large : élément, guilde, bâtiment, zone permacole ou fonctionnelle — tout ce qui est une instance de l'entité Élément, section 6). Exemples : paillage vers un poulailler, compost d'un composteur vers un potager, aromates vers la maison, nourriture du jardin vers la maison, transport (accès tracteur). Notion centrale pour l'évaluation, elle correspond à la matrice fonctionnelle et à l'agencement par diagramme de Venn de la méthodologie source — un flux mal placé se traduit directement par du temps de travail et une autonomie dégradés.

### 7.1 Schéma

| Champ | Description |
|---|---|
| `id` | Identifiant unique |
| `type_flux_id` | Optionnel — référence vers le catalogue structuré de types de flux (paillage, compost, aromates, nourriture, transport/accès, etc., extensible sur le même principe que le catalogue d'éléments) |
| `type_flux_libre` | Optionnel — texte libre, utilisé quand aucune entrée catalogue ne convient. L'un des deux champs `type_flux_id` / `type_flux_libre` doit être renseigné |
| `source_id` | Référence vers l'élément ou la zone d'origine — aucune contrainte de type, deux éléments quelconques peuvent être reliés |
| `destination_id` | Référence vers l'élément ou la zone de destination |
| `chemin_id` | Optionnel — référence vers un élément de type chemin ; s'il est renseigné, la distance est dérivée de son tracé réel plutôt que calculée à vol d'oiseau |
| `quantite` | Nombre avec unité, unité par défaut suggérée si `type_flux_id` est renseigné |
| `frequence` | Nombre d'occurrences plus une unité de période (jour, semaine, mois, saison, an) |
| `temps_travail` | Estimation saisie par l'utilisateur, avec sa propre unité de période (jour, semaine, saison, année) — non dérivée automatiquement de la distance ou de la fréquence |
| `distance` | Toujours **calculée**, jamais saisie : longueur du chemin rattaché si `chemin_id` est renseigné, sinon distance à vol d'oiseau entre les points de référence des deux extrémités (centroïde pour polygone/zone, centre pour cercle/ellipse, position pour point, milieu pour ligne) |

Le flux est toujours dirigé, de la source vers la destination.

### 7.2 Points de vigilance

- La pente éventuelle d'un chemin rattaché à un flux dépend d'une donnée d'altimétrie non disponible tant que l'import topographique IGN (section 2) reste hors périmètre MVP — ce n'est donc pas exploitable avant que ce point ouvert soit levé.
- `quantite`, `frequence` et `temps_travail` peuvent chacun porter une unité de période différente (ex. quantité par livraison, temps de travail par semaine). Le moteur d'évaluation devra normaliser ces périodes sur une base commune (probablement annualisée) pour agréger plusieurs flux d'un même scénario — à traiter dans le contrat d'intégration API d'évaluation (section 11).
- Un flux n'a pas de représentation géométrique propre à dessiner : il est rendu comme une relation logique entre les points de référence de ses deux extrémités, ou le long du chemin rattaché s'il existe.

## 8. Composition — nœud ELT

- Un ELT est un **nœud d'arborescence** : il porte un élément visuel propre dans PermaDesign, et regroupe des enfants de tout type (GLD, WRK, CMP, GNR, ou un autre ELT imbriqué).
- Usage : simplifier un design à une échelle donnée sans tout détailler immédiatement (ex. marquer la présence d'un potager sans détailler ses planches, guildes et chemins, voire ne jamais les détailler si la prestation ne le prévoit pas).
- **Visibilité** : contrôlée manuellement par l'utilisateur, comme un calque. Pas de cascade automatique — masquer un parent ELT n'affecte pas la visibilité de ses enfants.
- **Évaluation** : un ELT non détaillé (sans enfants) doit porter des attributs sommaires minimaux (surface propre issue de sa géométrie, catégorie fonctionnelle, éventuellement un ordre de grandeur estimé) pour alimenter le moteur d'évaluation. Dès qu'il reçoit des enfants, l'évaluation doit basculer sur l'agrégation des enfants plutôt que sur l'estimation grossière du parent, pour éviter des trous ou un double comptage.
- **Bascule retenue** : un élément qui a au moins un enfant est **évalué par ses enfants**. Sa surface, ses compteurs et son rendement propres sortent des totaux. Il reste transmis au moteur d'évaluation, marqué `evalue_par_enfants`, avec le `parent_id` de chaque élément. Sans enfant, il retrouve son estimation sommaire. La bascule est immédiate, sans action de l'utilisateur, et récursive : seules les feuilles d'un arbre de regroupements détaillé comptent. La fiche Élément l'indique.

## 9. Modèle Terrain / Scénario

- **Terrain** : porte l'ancrage géographique (transformation grille ↔ GPS), la référence de topographie, et les éléments préexistants communs (CMP) partagés par tous les scénarios de ce terrain.
- **Scénario** : variante de design sur un Terrain donné. Porte son propre ensemble d'éléments conçus (GLD/WRK/ELT/GNR). Référence le Terrain pour hériter des éléments préexistants sans duplication.
- Pas de mécanisme de branches/fusion façon contrôle de version entre scénarios (architecture volontairement plus simple).
- **Pas de statut explicite de scénario** côté PermaDesign (pas de brouillon/soumis/retenu/archivé). La promotion et le suivi du cycle de vie se font entièrement côté ERP, après livraison (10.3) ; PermaDesign peut afficher l'étape d'une livraison sans l'interpréter.
- Capture terrain disponible librement sur tout scénario, cohérent avec l'absence de statut.

## 10. Versions, livraisons et intégration ERP

### 10.1 Rôles dans l'écosystème

- **PermaDesign** fait des **scénarios** et des **versions** (conception). Il **livre** des versions à l'ERP et **obtient de l'ERP des informations complémentaires** sur les éléments livrés. C'est tout : il ne pilote aucun processus aval.
- **ERP** : **pivot de l'écosystème**, à la façon d'une plateforme BIM (environnement commun de données). Il est **maître du processus** : les étapes peuvent suivre la loi MOP (esquisse, APS, APD, PRO, DCE, EXE, récolement…), un processus BIM ou une méthode permacole, au choix du projet. Il stocke les **livrables** (base documentaire), assure le **suivi des réalisations** par la maîtrise d'œuvre et **fait le lien entre les outils** : il rattache aux éléments livrés un produit, des plans, une maquette IFC ou SketchUp, une implantation réelle…
- **PermaGuild** : propose le **référentiel de guildes** (consultable depuis PermaDesign, 11) ; les **plantations réelles et les entretiens** se font dans PermaGuild, qui peut aussi faire évoluer le modèle de guilde d'une implantation.
- **Outils métier** (BIM, SketchUp…, selon les professionnels) : plans des bâtiments, description des travaux. PermaDesign ne les connaît pas ; l'ERP fait le lien.

**Agnosticisme de processus** : PermaDesign peut connaître et afficher l'**étape** à laquelle une version a été livrée (libellé fourni par l'ERP), mais aucune de ses règles n'en dépend. Il n'embarque ni liste d'étapes, ni workflow, ni statut de scénario (9).

### 10.2 Support de travail et versions

- La **base de données** (cohérente avec la stack Django/PostgreSQL/PostGIS déjà en place sur l'ERP et PermaGuild) est le support opérationnel des interactions en direct.
- Les **versions de scénario** sont les points de sauvegarde délibérés : instantanés **immuables** de l'état complet de la conception (JSON, en base, dans la même transaction que le reste), nommés et numérotés, pris à la demande, d'office à la dérivation d'un scénario (12.15) et à chaque livraison. Elles servent au suivi des évolutions d'un projet client et se consultent en lecture seule.
- Les informations complémentaires reçues de l'ERP (10.5) **ne font pas partie de la conception** : elles n'entrent pas dans une version ni dans son empreinte (un rafraîchissement ne crée pas de « changement »).
- *Révision* : le prototype initial versionnait des snapshots JSON dans un dépôt git séparé ; ce mécanisme a été fusionné dans les versions (un seul historique, pas de dépôt à sauvegarder à part).
- Pas d'UI de diff visuelle grand public nécessaire au MVP.

### 10.3 Livraison à l'ERP

- **Livrer = publier une version** (existante, ou créée à l'occasion) : elle devient un **livrable** dans l'ERP.
- **Immuabilité des deux côtés** : l'ERP ne modifie jamais les éléments d'un livrable ; toute évolution de la conception passe par une **nouvelle version livrée** (nouvelle révision ou nouvel indice côté ERP, selon son processus). PermaDesign ne calcule plus de créations / mises à jour / archivages : un élément retiré est simplement absent du livrable suivant, et c'est l'ERP qui compare les livrables si son processus l'exige.
- **Contenu du livrable** : le modèle de la version (éléments avec leur identité, géométrie, attributs, zones, flux ; éléments préexistants du terrain en contexte), des pièces (image du plan), un lien de lecture et des métadonnées (terrain, scénario, version, auteur, date).
- **Guildes** : on choisit une guilde du référentiel, mais ce qu'on dessine est toujours une **implantation de guilde**. À la livraison, celle qui n'existe pas encore est créée dans PermaGuild avec le premier de ses statuts (projetée), à la position et avec le contour du dessin. Elle rejoint l'habitat quand un designer affiche le design au client. Celle qui existe n'est ni déplacée ni modifiée. Une guilde dessinée sans guilde choisie n'est pas implantée ; la livraison le signale.
- **Droit** : l'export est réservé aux comptes qui ont le droit de designer ; pour les autres, la fonction est absente de l'interface et refusée par le serveur.
- **Habitat** : le designer choisit un habitat parmi ceux où l'ERP lui reconnaît des droits, jamais une prestation ni une étape. Dans l'ERP, un designer affiche ensuite le design au client et le lie, s'il le souhaite, à un projet et à une étape.
- **Lien** : l'export porte un chemin relatif (l'adresse de PermaDesign est réglée dans l'ERP). Le designer y retrouve son scénario ; le client consulte cette version, et elle seule, sans compte.
- **Retour de l'ERP** : identifiant du livrable, habitat, indice et, à la première livraison d'un élément, sa référence ERP (10.4). La version garde la trace de ses livraisons (« exportée vers Les Terrasses, indice B, le … ») ; c'est une information, pas un état de la conception.
- **Tout scénario peut être livré** (un habitat peut recevoir plusieurs variantes). Le choix du scénario retenu relève du processus de l'ERP ; le « scénario de référence » de PermaDesign n'est qu'un repère de travail (proposé par défaut).

### 10.4 Référence externe et identité des éléments

- Chaque élément livré porte un **identifiant stable** d'une version et d'une livraison à l'autre (comme le GUID d'un objet IFC) : c'est ce qui permet à l'ERP de suivre « la mare » d'un livrable au suivant et d'y rattacher ses enrichissements.
- `reference_externe` pointe **uniquement** vers un objet ERP — l'**entrée pivot** de l'élément dans l'écosystème —, jamais directement vers un fichier ou un outil externe (IFC, SketchUp) : c'est l'ERP qui porte les liens vers ces ressources.
- Champ optionnel : vide tant qu'aucune livraison ou liaison n'a eu lieu (un élément peut exister en esquisse avant qu'un objet ERP lui corresponde).
- **Identité unique d'écosystème** : la référence est typée `type_objet:id` (ex. `guild_implantation:42`). PermaGuild appartient au même écosystème que l'ERP (une guilde implantée *est* l'objet ERP `GuildImplantation`) : la même référence sert à la livraison et à la synchronisation des relevés PermaGuild (import idempotent). Les sources hors écosystème (fichiers de relevé, outils tiers) se lient par un couple distinct `source_externe` / `id_source_externe`.

### 10.5 Informations complémentaires de l'ERP

L'ERP **enrichit** les éléments livrés sans modifier leur conception. Exemples : un modèle de guilde lié à son **implantation réelle** et à ses entretiens (PermaGuild) ; un poulailler lié à un **produit** (5.4) ou à des **plans** ; la zone 0 liée à une **maquette IFC** ou SketchUp et à la description des travaux ; l'**avancement de réalisation** suivi par la maîtrise d'œuvre.

Règle de stockage — **ce que PermaDesign utilise dans ses calculs, il le copie ; ce qu'il ne fait qu'afficher ou consulter, il le demande ou l'ouvre** :

| Besoin | Mode | Ce que PermaDesign garde |
|---|---|---|
| Identité de l'élément dans l'ERP | stockage | `reference_externe` (10.4) |
| Savoir qu'un élément a des ressources liées (pastille sur le plan, fiche Élément, rapport) | **résumé en cache**, rafraîchi par webservice | par ressource : nature (implantation, produit, plans, maquette, travaux…), libellé, application, lien d'ouverture, état ou étape éventuels, date de synchronisation |
| Détail d'une ressource (révision des plans, nomenclature, prix, historique d'entretien) | **webservice à la demande** (ouverture de la fiche) | rien |
| Visualiser la ressource | **lien profond fourni par l'ERP** (« Ouvrir dans PermaGuild », « Ouvrir la maquette ») | rien — jamais de copie de fichier IFC ou de plan |
| Données qui changent la conception ou ses indicateurs (implantation réelle, emprise et hauteur issues d'une maquette, coût d'un produit) | **copie importée**, horodatée, avec sa provenance | un relevé (6.2, 6.4), sur le modèle de l'import PermaGuild |

- **L'ERP résout les liens** : PermaDesign demande « quelles ressources sont liées à telle référence ? » et reçoit des couples application + lien. Il n'a pas à connaître chaque outil ; on peut en ajouter un sans toucher à PermaDesign.
- **La réalité n'écrase jamais le dessin** : une implantation réelle qui diffère, ou un modèle de guilde changé dans PermaGuild, arrive comme relevé ou information ; un **signalement de divergence** (12.6) est levé et le concepteur décide de reprendre ou non l'écart dans son scénario (puis dans une nouvelle version). Les livrables déjà publiés restent inchangés.
- **Mode dégradé** : ERP injoignable → la fiche affiche le résumé en cache avec sa date ; la consultation détaillée et l'ouverture des outils sont indisponibles, la conception continue.
- **Canal retour** : l'ERP → PermaDesign est un canal d'**information** (enrichissements, étapes, réalisation), jamais une écriture directe dans un scénario.

## 11. Contrat d'intégration — API d'évaluation

Deux surfaces distinctes :

1. **Indicateurs légers** (financier, écologique, autonomie, temps de travail/entretien, rendement) — appel API en **debounce** à chaque modification substantielle.
2. **Notation permacole complète** (moteur d'ombelles) — déclenchée explicitement par un **bouton**, jamais automatiquement.

Règles retenues :

- **Charge de l'appel debounce** : état complet du scénario à chaque appel (pas de différentiel — choix de simplicité pour le MVP).
- **Séquencement des appels** : chaque appel debounce est numéroté ; toute réponse dont le numéro est inférieur au dernier numéro déjà affiché est ignorée côté client. À implémenter dès le MVP pour éviter qu'une réponse obsolète écrase un résultat plus récent.
- **Modèle d'évaluation nommé et versionné** : chaque appel (indicateurs légers comme notation complète) porte un couple `modele` (nom) + `version` dans son payload, en anticipation d'une pluralité de modèles par secteur d'activité. Pour le MVP, ce couple n'est pas exposé dans l'interface (pas de sélecteur utilisateur), il est fixé par une configuration, mais **doit déjà figurer dans le contrat/mock d'API** pour éviter une rupture de contrat quand le choix sera exposé.
- **Épinglage de version** : un scénario déjà évalué reste épinglé sur la version du modèle utilisée lors de sa dernière évaluation. Pas de bascule automatique vers la dernière version — migration explicite requise. Cohérent avec la traçabilité historique déjà retenue pour la notation persistée.
- **Persistance de la notation complète** : chaque résultat du bouton de notation permacole est persisté et horodaté, rattaché au scénario **et au couple modèle/version utilisé**, selon le même principe de snapshot versionné que l'historique de géométrie. Permet la comparaison entre scénarios sans recalcul et garde une trace de l'évolution dans le temps.
- **Référentiel de guildes** (API externe) : utilisé au minimum pour filtrer les guildes compatibles par zone selon des contraintes pédoclimatiques. *Point ouvert : modalités exactes d'appel (au placement uniquement, ou aussi en réévaluation continue si une zone ou une géométrie change).*
- **Point de vigilance** : une divergence de géométrie (ex. capture terrain déplaçant une guilde hors de sa zone d'origine) peut invalider une compatibilité pédoclimatique déjà validée à la conception. Le mécanisme de détection de divergence avec proposition d'action (retenu pour l'appartenance de zone, section 6.1) devra probablement s'étendre à la validité des associations de guildes. *Point ouvert.*
- **Flux (section 7)** : les indicateurs de temps de travail et d'autonomie s'appuient directement sur les flux du scénario. Les payloads d'évaluation doivent inclure l'ensemble des flux, avec leurs quantités, fréquences et temps de travail normalisés sur une base de période commune avant envoi.
- **Surfaces transmises** : trois surfaces distinctes, jamais additionnées entre elles. La **surface du terrain** est celle du contour de la parcelle. La **surface des éléments** est la somme des surfaces dessinées des éléments aménagés, hors zones et hors regroupements détaillés (section 8). La **surface de chaque zone** est transmise à part (section 5.3). Le choix des ratios, par exemple la part du vivant dans l'aménagé ou dans le terrain, revient au moteur d'évaluation.

### 11.4 Estimation de rendement (module ERP)

Distincte du moteur d'évaluation/notation et du référentiel de guildes : portée par un **module de l'ERP**, avec son propre contrat, plutôt qu'un troisième système totalement indépendant.

- Paramètres optionnels : climat, coordonnées, pédologie (Unité Typologique de Sol), pratique culturale, surface, plante/guilde.
- Chaque paramètre peut être **fourni explicitement**, ou **déduit par le module ERP** à partir d'un identifiant de projet si l'information est déjà connue à cette échelle (ex. une pédologie déjà établie pour le terrain). Le snapshot enregistre dans tous les cas les paramètres réellement pris en compte, fournis ou déduits, jamais une simple mention « API utilisée » sans détail.
- **Climat et pédologie du Terrain** (section 9) : données de référence du terrain entier, **mises en cache en base** plutôt que redéduites à chaque appel.
  - Estimées une fois par leur fournisseur (port climat, port pédologie : Unité Typologique de Sol), puis relues. L'estimation est refaite si ses entrées changent (ancrage, altitude du relief importé).
  - **Saisie manuelle** par le propriétaire du terrain (station locale, analyse de sol) : elle prime, n'est jamais réestimée d'office, et « Réestimer » y renonce.
  - L'estimation de rendement les reçoit comme paramètres fournis, et le snapshot trace leur origine (estimation ou saisie).

- **Pluies mensuelles du Terrain** : cumul moyen, **décennal** et **centennal** de chaque mois (dépassé en moyenne une année sur 10, sur 100), en barres groupées et en tableau sur la fiche du terrain.
  - Chaque valeur est modifiable par le propriétaire (tableau de saisie, collage depuis un tableur), avec un champ libre **Référence** : provenance des données et valeurs modifiées à la main. Laissé vide sur des valeurs estimées retouchées, il devient « Estimation de PermaDesign, modifiée à la main ».
  - Par défaut, **estimées** d'après le climat du terrain : pluie annuelle répartie selon un régime type par zone climatique ; décennale et centennale par une loi gamma, avec une variabilité type (écart type de 50 à 80 % de la moyenne). Ordres de grandeur, à remplacer par les relevés d'une station.
  - Saisies, elles donnent la pluie annuelle du climat (leur somme). « Réestimer » y renonce.
  - Les moyennes servent aux périodes sèche et humide des baissières (6.7). Les cumuls mensuels rares n'y servent pas : ils ne disent rien de l'intensité d'une averse (coefficients de Montana).

## 12. UX — Modèle d'interaction du canvas

### 12.1 Paradigme d'outil

Sans mode persistant, façon city-builder : sélectionner un type dans le catalogue arme un curseur de pose ; après la pose, retour automatique à l'état de sélection par défaut. Pas de bascule explicite outil sélection / outil dessin comme dans un éditeur vectoriel classique.

Pour un type autorisant plusieurs primitives (ex. guilde : point, cercle, polygone), le choix du type dans le catalogue fait apparaître une sous-sélection rapide de la primitive avant l'armement du curseur de pose.

### 12.2 Sélection

Sélection multiple dès le MVP (rectangle de sélection, clic avec touche modificatrice), nécessaire pour le regroupement a posteriori d'éléments déjà placés en un nœud ELT.

### 12.3 Panneau de calques

Arborescence reflétant la hiérarchie de composition ELT (`parent_id`), pas une liste plate. Chaque nœud porte son propre contrôle de visibilité, sans cascade automatique vers ses enfants.

### 12.4 Accrochage (snapping)

Actif par défaut, à la grille et aux contours des zones existantes, pour limiter les chevauchements de zones permacoles dès la saisie. Dérogation ponctuelle via une touche modificatrice.

### 12.5 Bascule esquisse / vérifié terrain

Un bouton global au niveau du scénario, pas de bascule par élément. En vue terrain, tout élément disposant d'une capture terrain l'affiche ; tout élément n'en disposant pas encore affiche sa géométrie d'esquisse par repli automatique.

### 12.6 Signalements de divergence

Langage visuel unique, réutilisé pour tous les cas de divergence déjà identifiés dans le modèle (zone après capture terrain, chevauchement de zones permacoles, et futures invalidations de compatibilité de guilde) : un badge d'avertissement sur l'élément concerné, plus un panneau centralisé listant tous les signalements en attente.

Aucun signalement ne bloque l'interaction ni l'enregistrement. La proposition de résolution (ex. création d'une zone intermédiaire en cas de chevauchement) reste disponible dans le panneau de signalements tant qu'elle n'est pas traitée.

**Pentes inversées des baissières (6.6)** : un seul signalement par zone de baissières, qui donne le nombre de problèmes et de baissières touchées et cite les plus atteintes ; un autre réunit les baissières hors zone. Déduits du relief à l'affichage, non enregistrés : ni « appliquer » ni « ignorer », ils disparaissent quand le tracé est corrigé.

Ces badges suivent le même régime de visibilité que le reste du détail visuel au dézoom (voir 12.7) : ils disparaissent aux paliers éloignés (3 et 4).

### 12.7 Zoom et niveaux de détail (LOD)

Quatre paliers de niveau de détail, du plus rapproché au plus éloigné :

1. **Rapproché** : sprites/icônes complets, édition possible.
2. **Intermédiaire** : sprites retirés, seules les zones et les formes géométriques des éléments restent visibles, édition toujours possible.
3. **Éloigné** : les petits éléments sont réduits à leur coordonnée centrale (point) ; les zones, les lignes et les formes encore lisibles à l'écran gardent leur tracé. La grille reste visible (maille élargie), édition toujours possible.
4. **Très éloigné** : seules les zones, les guildes (les petites réduites en point) et les formes encore lisibles à l'écran restent visibles, tout le reste disparaît ainsi que la grille, **lecture seule** hors des zones.

**L'édition est possible tant que la grille est visible** (paliers 1 à 3). Au palier 4, seuls la consultation, le panoramique et le zoom le sont — **sauf pour les zones** (permacoles, fonctionnelles, de baissières), qui peuvent couvrir plusieurs hectares : elles se dessinent et se remodèlent (sommets) à tous les zooms, sans se déplacer d'un bloc de loin. Cohérent avec le paradigme sans mode : les outils de pose et d'édition sont simplement indisponibles à ce niveau plutôt que affichés mais inopérants. Cette limite ne vaut que pour l'édition sur le plan (pose, déplacement, remodelage à la souris) : les champs de la fiche Élément restent modifiables à tous les paliers, tant que l'utilisateur tient le stylo. La suppression aussi (touche Suppr, menu, fiche), puisqu'elle est annulable. Une bulle éphémère, à l'endroit du geste, dit ce qui s'est passé : « Déplacement impossible à cette distance » si l'on glisse un élément de trop loin, « Élément supprimé, Ctrl+Z pour annuler » après une suppression au palier 4.

**Échelle** : une barre d'échelle graphique (longueur ronde, dans le système d'unités de l'utilisateur) reste affichée à tous les paliers, y compris en lecture seule. Elle est exacte en vue plan ; en isométrie, elle vaut pour les longueurs horizontales de l'écran. Le carré de référence de la grille l'accompagne tant que la grille est visible. En 3D, la barre n'apparaît qu'en vue plan (l'échelle d'une perspective varie avec la profondeur).

*Point ouvert : les seuils de zoom exacts déclenchant chaque palier restent à ajuster empiriquement, pas figés à ce stade.*

Cette dégradation progressive résout au passage un risque de performance qu'une cellule de grille de quelques dizaines de centimètres aurait posé sur un terrain de plusieurs centaines d'hectares — la grille d'accrochage (résolution fixe, voir 12.8) reste distincte de la grille visuelle affichée à l'écran, qui suit cette logique de niveau de détail.

### 12.8 Édition d'une géométrie déjà posée

- **Cercle/ellipse** : vrai support ellipse dès le MVP — deux axes ajustables indépendamment plus une rotation, pas seulement un rayon unique.
- **Polygone et ligne** : ajout et suppression de sommets après le tracé initial dès le MVP, en plus du déplacement des sommets existants.

**Ruisseaux et sources, guidés par le relief** (clic droit, 2D et 3D ; relief importé et stylo requis, à tous les zooms) :

- **Adapter au relief** (ruisseau) : recale le tracé, à proximité (un quart de sa longueur, 12 m au plus ; davantage près d'un ouvrage, 30 m au plus), pour qu'il passe là où le terrain est localement le plus bas, sans remonter si possible. L'extrémité amont ne bouge pas ; l'extrémité aval peut glisser en travers du lit. Les sommets sont redistribués (60 intervalles au plus).
- **Créer l'écoulement** (source) : crée un ruisseau qui suit la plus grande pente depuis la source, jusqu'à la limite de la parcelle. L'eau déborde des creux de moins de 50 cm ; elle s'arrête dans une cuvette naturelle plus profonde (ou dans un ouvrage de plus de 2 m), et une bulle le dit.
- Le relief suivi est celui **du design** au moment de l'action : relief initial + modelé des ouvrages du scénario (6.5). L'eau qui rencontre un ouvrage (baissière, fossé, noue, canal, mare) y entre, le remplit et en ressort au débordement le plus bas, en pratique le bout le plus bas d'une baissière : le bourrelet, nivelé à la réalisation, n'est franchi qu'en dernier recours. Un ruisseau recalé franchit toutefois une baissière dont le débouché est trop loin de lui. Un terrassement est un nouveau sol.
- Le tracé n'est pas recalculé quand les ouvrages changent ensuite : relancer l'action. Les deux actions s'annulent (Ctrl+Z).

**Courant** : les lignes d'eau (types de la catégorie « Eau » tracés en ligne : ruisseau, canal, fossé, noue, baissière) portent de petits triangles sombres qui glissent vers l'aval, en 2D et en 3D, à tous les zooms. Le sens se lit aussi à l'arrêt (forme, pas seulement mouvement) : export PNG, ou animations désactivées, où les triangles restent affichés mais fixes. Les animations sont activées par défaut (sauf système réglé pour les réduire) ; elles se règlent dans les paramètres (du profil et du terrain) et dans le menu « Vue » de la carte : une seule préférence, propre au navigateur. L'aval est l'extrémité la plus basse sur le relief du design ; à plat (moins de 5 cm d'écart) ou sans relief importé, c'est le sens du dessin. Dans une baissière, l'eau va vers le trop-plein (6.6) ; sans trop-plein choisi, une baissière de niveau n'a pas de courant : elle retient l'eau et l'infiltre.

### 12.9 Système d'unités

- Toute donnée numérique portant une unité (taille de cellule de grille, attributs numériques du catalogue en 5.1) est **stockée en interne dans une unité canonique unique** (métrique), et **convertie à l'affichage et à la saisie** selon la préférence système d'unité de l'utilisateur (métrique ou impérial). Évite toute ambiguïté ou corruption liée à un stockage mélangé.
- La taille de cellule de grille est un **préréglage**, pas une simple conversion : 40 cm (métrique) et 16 pouces (impérial, entraxe de charpente standard aux États-Unis) sont deux valeurs légitimement différentes proposées selon le système choisi, pas deux affichages de la même valeur.

### 12.10 Barre d'outils du catalogue

- Barre d'outils avec recherche textuelle et filtrage par catégorie, plutôt qu'une arborescence dépliable ou une palette radiale — pensée pour rester utilisable à mesure que le catalogue grossit au fil des designs réels (section 5.2).
- Un type à primitive unique arme directement le curseur de pose au clic (paradigme sans mode, 12.1).
- Un type à primitives multiples (ex. guilde) ouvre un **popover contextuel** juste à côté de l'entrée cliquée, proposant le choix de primitive avant l'armement du curseur de pose.
- Une entrée fixe **élément libre** reste toujours disponible dans la barre d'outils, indépendamment de la recherche et des catégories, pour poser un GNR non catalogué avec une simple description texte — même logique que le texte libre déjà retenu pour les flux non catalogués (7.1).

### 12.11 Création de flux

Mode dédié, distinct du placement d'éléments : l'utilisateur clique d'abord sur l'élément source, puis sur l'élément destination, avant qu'une sélection du type de flux (catalogue structuré ou texte libre, section 7.1) n'apparaisse.

### 12.12 Panneau d'attributs

Panneau latéral fixe, à l'opposé de la barre d'outils du catalogue, affichant les champs JSONB propres au type de l'élément actuellement sélectionné (section 5.1). Cohérent avec le panneau de calques déjà retenu pour la hiérarchie ELT (12.3), qui occupe vraisemblablement un troisième espace de l'interface.

### 12.13 Édition du catalogue

Hors interface pour le MVP : l'ajout de nouveaux types, attributs, primitives autorisées ou catégories se fait en back-office ou directement en base de données, pas dans PermaDesign lui-même. Cohérent avec l'intention de constituer la bibliothèque au fil des designs réels plutôt que de la figer d'avance (5.2).

### 12.14 Création et configuration d'un Terrain

Le point d'ancrage GPS est **obligatoire** à la création d'un Terrain — un terrain sans ancrage réel n'a pas de sens d'usage, même si le modèle de coordonnées (3.2) le tolérerait techniquement, puisque les positions des éléments sont stockées en coordonnées de grille locale, indépendamment de la transformation GPS.

**Flux de création** : un sélecteur de carte mondiale, à la manière d'OpenStreetMap ou Google Maps — pan, zoom, clic pour poser le point de référence — couplé à un champ de saisie de coordonnées GPS directes, synchronisé dans les deux sens (saisir des coordonnées recentre la carte et pose le point ; cliquer sur la carte remplit le champ). Une **recherche par adresse ou nom de lieu** (géocodage) est nécessaire dès le MVP pour accélérer la localisation, en complément du pan/zoom manuel.

Ce sélecteur mondial est une pièce d'interface distincte du canvas de conception : il travaille en coordonnées géographiques réelles à l'échelle du monde, alors que le canvas travaille en coordonnées de grille locale (3.2). **OpenStreetMap** suffit comme fond de carte pour ce sélecteur au MVP (le plan IGN, la photo aérienne et le calque du cadastre, section 2, sont proposés en plus) — besoin plus léger que l'import topographique IGN déjà différé (section 2), puisqu'il s'agit seulement de pointer un lieu, pas d'importer des données d'altimétrie ou de cadastre.

Seul le point GPS bloque la création. L'échelle (mètres par cellule de grille) et la rotation restent à une valeur par défaut, modifiables ensuite depuis les paramètres du terrain, sans étape supplémentaire obligatoire à la création.

### 12.15 Scénarios : création, duplication et bascule

- Un nouveau scénario peut être créé vide (héritant uniquement des éléments préexistants CMP du Terrain, section 9), ou par **duplication ponctuelle** d'un scénario existant, qui en copie l'état courant comme point de départ indépendant. Pas de lien vivant ensuite entre l'original et la copie, cohérent avec l'absence de branches/fusion.
- La duplication ne copie **pas** l'historique : chaque élément dupliqué repart avec un unique stade esquisse correspondant à son état courant au moment de la copie, sans reprendre les stades vérifié terrain antérieurs ni l'historique de rendement (6.4) — un scénario dupliqué est une nouvelle variante hypothétique, pas la continuation d'un relevé terrain réel.
- La duplication **conserve** `reference_externe` : la variante reste liée aux mêmes objets réels (ex. guildes implantées) et reçoit leurs relevés PermaGuild. Elle peut être livrée comme toute version (10.3) ; le choix du scénario retenu appartient au processus de l'ERP.
- La notation permacole persistée (11) n'est pas copiée : un scénario dupliqué démarre sans historique d'évaluation, à réévaluer.
- La bascule entre scénarios d'un même terrain se fait par un **sélecteur direct dans le canvas** (barre ou en-tête persistant), sans quitter la vue de dessin. Ce même en-tête porte vraisemblablement aussi la bascule esquisse/terrain (12.5) et les actions dupliquer/nouveau scénario/livrer à l'ERP (10.3).

### 12.16 Tableau de bord — indicateurs légers

- Panneau ouvert à la demande (bouton ou onglet), **masqué par défaut** — ne charge pas en continu l'interface de conception, à la différence d'une barre HUD permanente.
- Affiche les indicateurs légers (financier, écologique, autonomie, temps de travail/entretien, rendement agrégé) issus de l'appel debounce (11), avec le séquencement déjà retenu pour éviter qu'une réponse obsolète écrase un résultat plus récent.
- Le rendement affiché ici agrège les `historique_rendement` (6.4) de tous les éléments cultivables du scénario ; le détail par élément reste accessible via le panneau d'attributs (12.12).

### 12.17 Notation permacole complète

- Diagramme radial (façon fleur/pétales, cohérent avec le vocabulaire d'ombelles de la méthodologie), affiché dans un **panneau dédié** que l'utilisateur peut garder ouvert à côté du canvas, plutôt qu'une fenêtre modale bloquante — cohérent avec le principe déjà retenu de ne jamais interrompre le flux de conception.
- Déclenché par le bouton de notation complète (11) ; résultat persisté et horodaté par scénario et par couple modèle/version (11).

### 12.18 Comparaison entre scénarios

Hors périmètre pour le MVP : chaque scénario se consulte individuellement, pas de vue côte à côte. La donnée nécessaire à une comparaison future (notation persistée par scénario et version, section 11) est déjà en place, ce qui rend cette vue ajoutable ultérieurement sans changement de modèle.

### 12.19 Annotations et commentaires

Deux mécanismes distincts :

- **Annotation** : élément de design. Note markdown rattachée à un élément et affichée sur le plan dans une boîte toujours face à l'écran. Elle fait partie de la conception : elle se pose, s'édite, se déplace et se supprime **en tenant le stylo**, figure dans les versions et dans l'historique annuler / rétablir. Chaque annotation se **ferme unitairement** (masquer). En lecture, fermer ne vaut que pour l'affichage. Les **exports image** reprennent les annotations affichées, à leur place et sans leur barre d'outils. Les annotations successives d'un même élément sont décalées pour ne pas se recouvrir.
- **Commentaire** : avis d'un lecteur à l'intention des designers, sur un élément ou sur le scénario.
  - **Signé** (nom de l'utilisateur, date et heure UTC), il se poste **sans le stylo** par tout lecteur du scénario.
  - Ce n'est pas de la conception : il n'entre ni dans les versions ni dans les livraisons, et n'est pas copié à la dérivation.
  - Les designers (propriétaire, éditeurs) le marquent **traité** ; l'auteur ou un designer le supprime.
  - **Réponses** : chaque commentaire ouvre un **fil de discussion**, comme sur les réseaux sociaux.
    - Il n'y a qu'un niveau de réponses : répondre à une réponse prolonge le même fil et mentionne son auteur (« @Nom »).
    - Une réponse vise le même élément que le fil. Elle est signée et notifiée comme tout commentaire.
    - « Traité » s'applique au fil : il se coche sur le commentaire d'origine et grise tout le fil, réponses comprises. Supprimer le commentaire d'origine supprime le fil.
  - **Saisie** : par le clic droit « Commenter… », dans une boîte flottante identique à celle de l'annotation, posée à l'endroit du clic. Aussi depuis le panneau des commentaires de l'élément, ou depuis la fenêtre générale.
  - **Lu / non lu**, par utilisateur (l'auteur a lu le sien). Les non-lus sont notifiés :
    - par le compteur 💬 de l'en-tête, orangé tant qu'il y a des non-lus ;
    - par une icône bulle sur les éléments commentés, orangée avec un point rouge s'ils ont des non-lus, en 2D et en 3D, masquable comme les pastilles des ressources. Dans la bulle, des lignes de texte signalent des fils encore ouverts ; une coche verte, des fils tous traités ;
    - par la marque « nouveau » dans les listes. Un commentaire affiché est marqué lu.
  - **Fiche Élément** : un bouton « Commentaires » en bas de la fiche ouvre un panneau dédié, qui remplace la fiche ; le fermer y revient.
  - **Fenêtre « Commentaires du design »**, ouverte par le compteur de l'en-tête : tous les commentaires classés par élément (le scénario d'abord, puis les éléments par ordre alphabétique, puis les éléments supprimés), avec la saisie d'un nouveau commentaire sur le scénario ou sur un élément au choix.

En lecture, la fiche Élément désactive les champs de conception, et le menu contextuel grise les actions de conception (coller, annoter, texture, perspectives, supprimer). Copier, commenter et afficher / masquer les annotations restent possibles.

## 13. Direction graphique

### 13.1 Perspective et technologie de rendu

- **Perspective isométrique**, façon city-builder, plutôt qu'une vue du dessus classique.
- Le modèle géométrique **reste stocké en coordonnées 2D à plat**, vue du dessus (section 3.2 : grille, zones, transformation GPS) : l'isométrie est une **projection de rendu appliquée à l'affichage**, une caméra virtuelle, pas un changement du modèle de données.
- **Moteur de rendu canvas/WebGL orienté jeu** (ex. PixiJS), plus adapté à l'isométrie et à la performance qu'un rendu SVG pur, notamment pour le tri en profondeur des éléments et l'affichage d'un grand nombre de sprites sur un terrain étendu.

### 13.2 Exigences d'implémentation propres à l'isométrie

- **Tri en profondeur** (depth sorting) : les éléments doivent être dessinés de l'arrière vers l'avant selon leur position dans le monde, pour que les occultations visuelles soient correctes — absent d'une vue du dessus classique.
- **Projection inverse** : toute interaction de pointage (clic, glissement d'un sommet ou d'une poignée, 12.8) doit repasser du repère écran au repère du monde via la projection inverse avant d'être appliquée à la géométrie stockée.
- Un cercle en coordonnées du monde apparaît visuellement comme une ellipse une fois projeté à l'écran, du fait du raccourci isométrique — à ne pas confondre avec la primitive ellipse elle-même (3.1), qui reste une forme distincte définie en coordonnées du monde.

### 13.3 Icônes de catalogue

- Chaque entrée du catalogue (section 5) porte une icône en tant que **donnée de configuration**, remplaçable sans toucher au code.
- Pour le MVP, des **icônes de substitution plates et schématiques** suffisent, même posées sur un fond isométrique — pas besoin d'icônes déjà stylisées en isométrique à ce stade, pour ne pas ralentir le développement initial.

### 13.4 Système de couleur et accessibilité

**Contrainte d'accessibilité non négociable** : conçu pour rester lisible en daltonisme (protanopie/deutéranopie notamment), ce qui exclut tout encodage reposant sur un changement de **teinte** seul, en particulier la paire rouge/vert et les dégradés traversant jaune-vert.

- **Zones permacoles numérotées (5.3)** : dégradé **mono-teinte**, vert très pâle (zone 1) à vert profond (zone 5) — variation de clarté uniquement, jamais de changement de teinte. Le numéro de zone est **toujours** affiché en texte sur la zone, jamais porté par la seule couleur.
- **Zones fonctionnelles libres** : famille de teinte distincte des verts (ex. bleu-gris désaturé), pour ne jamais se confondre visuellement avec le zonage permacole.
- **Zones de sol** : teintes de terre selon la texture, écrite en étiquette, et contour en points.
- **Badges de signalement (12.6)** : forme distincte (icône, pas une simple pastille de couleur), teinte bleu ou orange plutôt que rouge/vert.
- **Distinction esquisse / vérifié terrain (12.5)** : encodée par le style de trait (pointillé/plein), pas par la couleur, cohérent avec ce qui était déjà pressenti.
- **Neutres et fond** : blanc cassé, beige naturel, gris chaud — pas de blanc pur ni de noir pur.
- **Ambiance générale** : naturel, sobre, pragmatique — outil de jardinier sérieux plutôt que jeu vidéo, tout en gardant la légèreté d'interaction d'un city-builder (13.1).

### 13.5 Imagerie et typographie

- **Imagerie** : jardins-forêts en vue isométrique, guildes représentées comme des groupements de plantes stylisés, mares, poulaillers, serres — esthétique de carnet de jardin plutôt que rendu photoréaliste.
- **Typographie** : sans-serif géométrique et arrondie pour les titres, sans-serif utilitaire pour le corps de texte.

## 14. Points ouverts (à traiter dans les prochaines sessions)

- Liste exhaustive des attributs spécifiques par type de catalogue (au-delà des catégories et exemples déjà esquissés en section 5.2) et de leurs types de données précis.
- Catalogue structuré des types de flux (paillage, compost, aromates, nourriture, transport/accès, etc.) et unités par défaut associées — non détaillé, seule la structure de l'entité Flux est posée (section 7).
- Règle de normalisation des périodes hétérogènes (`quantite`, `frequence`, `temps_travail`) pour l'agrégation des flux par le moteur d'évaluation (section 11).
- Interface exacte du mode de recherche/filtre de la barre d'outils du catalogue (facettes disponibles au-delà du nom et de la catégorie).
- Seuils de zoom exacts déclenchant chaque palier de niveau de détail (voir 12.7).
- Modalités d'appel au référentiel de guildes (ponctuel au placement vs réévaluation continue).
- Choix entre PermaGuild existant et quatrième application dédiée pour la capture terrain.
- Extension éventuelle du mécanisme de détection de divergence à la validité des associations de guildes après déplacement.
- Contrat d'API de livraison (10.3) : format du paquet livrable, pièces jointes, liste des étapes proposées par l'ERP pour un projet, accusé de réception.
- API des ressources liées (10.5) : résolution des liens par l'ERP, natures de ressources, fréquence de rafraîchissement du cache (à l'ouverture, périodique, ou notification de l'ERP).
- Identité stable d'un élément à travers une dérivation de scénario (10.4) : nouvelle identité pour la copie, ou rattachement à l'élément d'origine (`origine_id`).
- Stockage des points de contrôle de courbe (mode ligne courbe) : polyligne échantillonnée seule, ou conservation aussi des points de contrôle d'origine.
- Vue de comparaison entre scénarios (12.18), différée au-delà du MVP.
- Production des icônes définitives de catalogue, au-delà des icônes de substitution retenues pour le MVP (13.3).

## 15. Territoires

Échelle au-dessus du terrain, pour les grands propriétaires fonciers et les collectivités : une carte délimitée (domaine, commune, bassin versant) où figurent des terrains.

### 15.1 Un terrain d'une autre échelle

- Un territoire est un `Terrain` dont l'`echelle` vaut `territoire` : relief, scénarios, versions, partage, verrou d'édition et calculs d'eau sont ceux d'un terrain. L'échelle est choisie à la création et ne change plus.
- La taille de cellule est réglée d'office sur l'étendue (environ 50 cellules de large). La carte s'ouvre en vue du dessus.
- Chaque type du catalogue dit à quelles `echelles` il se pose.
- Un territoire n'est ni évalué ni noté : pas d'indicateurs de design, ni de fleur permacole.

### 15.2 Terrains intégrés

- À la création, puis à tout moment, le logiciel propose les terrains situés dans les limites, au moins en partie, et que l'utilisateur peut lire. Ceux qu'il valide deviennent des **boîtes grises** nommées d'après le terrain (type `terrain_integre`).
- Le nom et les limites d'une boîte suivent le terrain et ne se modifient que là. Retirer un terrain ne le supprime pas ; réintégré dans les 30 jours, il retrouve ses ressources et ses flux.
- Le propriétaire du territoire intègre et retire ; celui d'un terrain peut en retirer le sien. Intégrer un terrain n'en donne pas l'accès : l'ouvrir demande les droits habituels.
- On ouvre un terrain depuis la carte (double-clic, ou sa fiche). Le fil d'Ariane devient « Mes territoires › Territoire › Terrain », et cliquer sur le territoire ramène à sa carte.

### 15.3 Sémiologie et perspectives

| Moyen | Ce qu'il dit |
|---|---|
| Couleur de l'aplat | nature d'une zone (terrain en gris, pôles) |
| Épaisseur et tireté | rang d'une voie ou d'une limite, état d'un corridor écologique |
| Trames et hachures | contraintes superposées : une orientation par risque, plus serrée quand l'aléa est fort |
| Flèches pondérées | échanges, d'autant plus épais que la quantité annuelle est grande |

- **Secteurs** : vents dominants (orientés d'après leur origine), incendie, inondation, autre risque, ombres portées.
- **Continuités écologiques** (trame verte et bleue) : haies, bandes boisées, mares en bordure, corridors.
- **Franchissements d'eau** : exutoires de baissière, trop-pleins de mare, fossés à la limite d'un terrain.
- **Communs** : retenue collinaire, plateforme de compostage, pépinière, atelier de transformation, stockage, méthanisation. **Pôles** : transformation, énergie, réservoir de biodiversité, bassin de consommation.
- Une perspective peut être **isolée** : elle reste seule affichée, avec les terrains pour repère, et la barre de construction n'en montre que les outils. C'est ainsi que se travaillent les keylines et baissières.

### 15.4 Échanges

- Chaque terrain, commun ou pôle expose des **connecteurs** : ressources en surplus ou en besoin, avec quantité, unité et période.
- Le bilan est tenu par ressource et par unité, ramené à l'année. Un besoin n'est couvert que par un flux chiffré qui y arrive.
- Le logiciel propose de relier les surplus aux besoins, du plus proche au plus lointain.

### 15.5 Ombres portées

Calculées à la demande d'après le relief (territoire et 300 m autour) et la hauteur des grands bâtiments, pour une saison et une part minimale du jour à l'ombre. Le résultat est posé en zones, modifiables, et remplace le calcul précédent de la même saison.

### 15.6 Éléments vus d'une carte à l'autre

- Sur un **terrain**, ce que le scénario de référence du territoire pose dans ses limites apparaît dans un calque à part, découpé à ces limites. Sur un **territoire**, chaque terrain montre ses interfaces : sorties d'eau, haies et mares en bordure.
- Ces éléments ne se modifient que sur leur carte d'origine, ne sont jamais enregistrés avec l'autre, et n'apparaissent pas dans ses versions.
- Ils sont informatifs : ils n'entrent ni dans l'évaluation, ni dans le terrassement, ni dans les calculs d'eau du terrain.
