# Livrable 2 — Entités et modèle de données

Inventaire des entités métier décrites dans le livre, avec leurs propriétés essentielles, leurs relations et leur affectation produit. La version structurée et importable est dans `02_entites_modele_donnees.json`.

Légende affectation produit :
- **PG** = PermaGuild (mobile grand public, guildes géoréférencées)
- **ERP** = ERP habitat (gestion projet long terme, intermédiation, suivi multi-années)
- **BE** = Bureau d'étude (design permacole IA-assisté, produit des livrables pour l'ERP)
- **SHARED** = entité partagée par plusieurs produits (référentiel commun)

Légende source : `explicite` (entité nommée et décrite dans le livre) ; `dérivé` (entité reconstituée par recoupement, nécessaire à l'implémentation mais non nommée telle quelle).

Note transverse importante : le livre pose un **modèle d'élément récursif et multi-typé** (un élément peut contenir des éléments, et une guilde peut contenir des guildes). Le modèle de données doit donc être un **graphe** (entités + relations typées), pas un simple ensemble de tables plates. Voir livrable 5 pour les décisions associées.

---

## A. Cœur du domaine (référentiel partagé)

### Habitat / Écosystème habité
`explicite` · **SHARED**
L'objet racine : un socio-écosystème conçu avec la permaculture.
Propriétés : id, nom, type d'habitat (durable / écologique / permacole), échelle (urbain / périurbain / rural / territorial), type de projet (neuf / rénovation / réhabilitation / transition), unité foncière liée, surface totale, localisation géographique, état (avant/après projet), évaluation permacole courante, vision associée.
Relations : 1–N Zones ; 1–N Bâtiments ; 1–1 Vision ; 1–N Cycles Vobredim ; 1–N Évaluations permacoles (versionnées) ; appartient à 0–1 Écolieu / Domaine.

### Unité foncière / Terrain / Domaine
`explicite` · **SHARED**
Le foncier support de l'habitat.
Propriétés : id, surface, géométrie (parcelle/SIG), topographie, hydrographie, type de sol (horizons, analyses), pédoclimat, environnement étendu (zone 6), règles d'urbanisme applicables, bordures.
Relations : porte des Zones ; contient Composants inhérents (sol, eau, relief, microclimats).
Note : « Domaine » (ch10) = unité foncière agrégeant plusieurs lieux-dits, bois, chemins, points d'eau, espace agricole.

### Zone (zone fonctionnelle)
`explicite` · **SHARED** (création/édition surtout **BE**, consultation **ERP**, affichage **PG**)
Subdivision fonctionnelle de l'espace.
Propriétés : id, nom (codage qualitatif, ex. `Z3`), fonction(s) fonctionnelle(s) (logement, loisirs, production, stockage, compostage, conservation...), **zone permacole** (valeur 0 à 6, décimales autorisées : 3,5 / 4,5...), surface, géométrie (SIG), zone parente (arborescence : zones dans les zones), flux associés.
Relations : appartient à 1 Habitat/Terrain ; 0–1 zone parente, 0–N zones enfants ; contient 0–N Éléments ; reliée à des Flux.

### Élément (du design) — entité abstraite
`explicite` · **SHARED**
Brique générique du design, récursive. Trois sous-types : Guilde, Ouvrage, Composant inhérent.
Propriétés communes : id, nom (codage qualitatif), type d'élément, zone permacole cible, position relative / géolocalisation (SIG), fonctions, fonctions potentielles, besoins, contraintes, éléments enfants (récursivité).
Relations : appartient à 0–1 Zone ; 0–N Relations vers d'autres éléments ; 0–N enfants (même typologie).

### Composant inhérent
`explicite` · **SHARED**
Élément décrivant le système au moment de l'évaluation : plante/espèce, animal, ressource en eau, sol, topologie, microclimat.
Propriétés : hérite d'Élément + nature (plante / animal / eau / sol / relief / microclimat).
Relations : peut composer une Guilde.

### Ouvrage à réaliser
`explicite` · **BE** (conçu) + **ERP** (réalisé/suivi)
Élément à construire, bâtiment ou paysager (maison, annexe, muret, mare, chemin, clôture, serre, cuve...).
Propriétés : hérite d'Élément + descriptif technique, lot(s), ouvrages élémentaires, coût prévisionnel, statut de réalisation.
Relations : décomposé en Ouvrages élémentaires regroupés par Lot ; transposable en Descriptif technique.

---

## B. Guildes et catalogue végétal/animal

### Guilde
`explicite` · **PG** + **BE** + **SHARED**
Association de végétaux (et parfois animaux/champignons), récursive, organisée en strates.
Propriétés : id, nom, **catégorie** (établissement / nourricière / biodiversité / paysagère), strates, composition (espèces/variétés, animaux, champignons), positionnements relatifs, **zone permacole cible**, contraintes pédoclimatiques, fonctions attendues, conseils de plantation, calendrier d'entretien, rendements estimés (selon mode cultural), sous-guildes, géolocalisation de l'instance.
Relations : composée de Composants inhérents (plantes/animaux) ; 0–N sous-guildes ; placée dans 1 Zone ; produit un Calendrier d'actions.
Distinction à modéliser : **Guilde-modèle** (template du catalogue, réutilisable, IA-assisté côté BE) vs **Guilde-instance** (placée et géolocalisée sur un habitat, suivie côté PG/ERP). Voir livrable 5.

### Guilde agroécologique
`explicite` · **BE** + **ERP**
Guilde à l'échelle parcellaire/territoriale (zone 3,5), mosaïque d'habitats, chacun étant une guilde, avec sous-guildes ; couple culture, élevage, agroforesterie.
Propriétés : hérite de Guilde + parcelle, animaux associés, productions multiples, rendements à l'hectare.
Relations : composée de sous-guildes agroécologiques et de guildes ; reliée aux haies/réduits boisés (continuité écologique zone 3→5).

### Espèce / Variété (catalogue)
`explicite` (via codage et exemples) · **SHARED**
Référentiel botanique/zoologique.
Propriétés : id, nom commun, nom latin, trigramme (codage), type (arbre, arbuste, herbacée, hélophyte, hydrophyte, couvre-sol, grimpante...), strate, fonctions (fixation azote, mellifère, comestible, brise-vent, bois d'œuvre...), besoins pédoclimatiques, rendement type, comestibilité, période de récolte.
Relations : composent des Guildes ; rattachées à des Variétés.

### Animal (catalogue + instance)
`explicite` · **SHARED**
Propriétés : id, espèce (poule, mouton, vache, brebis, truie, cochon, cheval, abeille, lapin, escargot, poisson...), fonctions (production, auxiliaire de travail, fertilisation, pâturage...), besoins (eau, abri, alimentation, congénères), contraintes (GES, bruit, déstructuration du sol), zone permacole, abri associé.
Relations : composent des Guildes/guildes agroécologiques ; rattachés à des Ouvrages (poulailler, enclos, étable...).

### Fonction / Besoin / Contrainte
`explicite` · **SHARED** (référentiel)
Propriétés portées par les éléments, et catalogue réutilisable pour l'analyse fonctionnelle.
Propriétés : id, libellé, type (fonction / fonction potentielle / besoin / contrainte), unité de mesure éventuelle.
Relations : rattachés à des Éléments ; mis en correspondance avec des Objectifs (analyse fonctionnelle).

### Relation entre éléments
`explicite` · **BE**
Lien typé entre deux éléments, support de l'analyse fonctionnelle. Porte des fonctions (cas de l'émergence).
Propriétés : id, élément source, élément cible, **type** (émergence / dépendance / compensation), fonction(s) portée(s).
Relations : connecte deux Éléments ; alimente la mise à jour des Flux.

### Flux
`explicite` · **BE** + **ERP**
Circulation de matière, d'énergie, de personnes ou d'eau dans le design.
Propriétés : id, nature (matière / énergie / déchet / eau / personne), origine, destination, niveau (principal / secondaire), matérialisation (chemin/voie), géométrie.
Relations : lie des Zones et des Éléments.

---

## C. Conception et réalisation (cycle de projet)

### Vision
`explicite` · **BE** + **ERP**
Cadre long terme du projet (besoins, objectifs, valeurs, aspirations). Itération accélérée et quasi complète de Vobredim.
Propriétés : id, habitat, objectifs long terme, valeurs, aspirations, design global préliminaire, macro-planning, gouvernance associée (projets collectifs).
Relations : 1–1 Habitat ; produit le design global initial ; rarement mise à jour (sauf changement majeur décidé par le copil).

### Cycle Vobredim / Itération
`explicite` · **BE** + **ERP**
Instance d'exécution du cycle (complet ou partiel), récursif et itératif.
Propriétés : id, habitat ou élément concerné, type (complet / partiel / récursif sur un élément), étape courante, statut, parent (récursivité), historique.
Relations : composé d'Étapes ; peut être imbriqué dans une Étape Design (récursif) ; produit des livrables.

### Étape Vobredim
`explicite` · **BE** + **ERP**
Une des huit étapes (Vision, Observation, Bordures, Ressources, Évaluation, Design, Implantation, Maintenance).
Propriétés : id, type d'étape, livrables, statut, données collectées (relevés, analyses, entretiens).
Relations : appartient à un Cycle ; produit des Livrables et des Objectifs SMART (pour l'Évaluation).

### Objectif SMART
`explicite` · **BE** + **ERP**
Objectif spécifique issu de l'Évaluation.
Propriétés : id, libellé, spécification, mesure/indicateur, atteignabilité (ressources), fonction reliée, temporalité/priorité, statut, rattachement (chemin critique ou non, pour l'Implantation).
Relations : dérivé d'une analyse AFOC ; rattaché à des Fonctions ; tracé jusqu'aux Ouvrages/Tâches.

### Descriptif technique / Ouvrage élémentaire / Lot
`explicite` · **BE** (rédigé) + **ERP** (chiffré/suivi)
Décomposition de l'ouvrage en lots et ouvrages élémentaires.
Propriétés ouvrage élémentaire : numéro, localisation, mode de métré, composants (matériaux et performances, dimensions, rendu visuel), critères de mise en œuvre (aspect général, points particuliers, interfaces, qualité attendue, tolérances).
Relations : un Ouvrage = N ouvrages élémentaires regroupés par Lot ; interfaces entre ouvrages élémentaires.

### Modèle (de conception)
`explicite` · **BE**
Vue de modélisation d'un aspect (architectural, économique, thermique, énergétique, santé/bien-être, ACV ; côté jardin : zones fonctionnelles, paysager, gestion de l'eau, écologie, évolution, rotation, entretien).
Propriétés : id, type de modèle, niveau de détail (LOD/ND 100–500), notions pivots partagées.
Relations : faiblement couplé aux autres modèles, fédéré par les notions pivots ; agrégé dans le PIM/ERP.

### Matériau
`explicite` · **BE** + **ERP**
Propriétés : id, nom, catégorie (biosourcé / géosourcé / recyclé / conventionnel), performances (R, U...), énergie grise/ACV, provenance (localité), classe (ex. bois classe 2/4), usage (structure / isolant / finition).
Relations : composent des Ouvrages élémentaires ; alimentent les ombelles biosourcé / localité / climat / santé environnementale.

---

## D. Évaluation et indicateurs

### Évaluation permacole
`explicite` · **SHARED** (calcul **ERP/BE**, affichage **PG/ERP**)
Application de la fleur à un habitat, à un instant (versionnée : avant/après projet, à chaque prestation).
Propriétés : id, habitat, date/version, douze notes d'ombelles, points positifs/négatifs par ombelle.
Relations : 12 Notes d'ombelle ; mise à jour automatique à chaque modification dans l'ERP ; sert de boussole.

### Ombelle / Note
`explicite` · **SHARED**
Propriétés : id, ombelle (parmi les 12), catégorie (écologique / autonomie individuelle / autonomie collective), note (A–G), critères qualitatifs/quantitatifs, points positifs, points négatifs.
Relations : composent une Évaluation permacole.

### Indicateur permacirculaire / Empreinte écologique
`explicite` · **ERP**
Propriétés : id, type (quantitatif / qualitatif), filière (ressources / énergie / déchets), valeur, unité (dont hectares globaux), échelle (individuel / activité / domaine / communal / territorial), période.
Relations : agrégés par l'ERP (supervision) ; alimentent l'ombelle permacircularité ; calculés automatiquement.

---

## E. Acteurs, prestations, organisation (ERP)

### Acteur / Partie prenante
`explicite` · **ERP**
Propriétés : id, type (maître d'ouvrage / designer permacole / architecte / artisan / entrepreneur / paysagiste / wwoofer / résident / copropriétaire / financeur / association), coordonnées, périmètre d'accès (EDC), localité.
Relations : intervient sur des Projets/Prestations ; détient des Rôles ; rattaché à des Structures.

### Rôle Designer permacole
`explicite` · **ERP**
Rôle (et non personne unique) porté successivement par plusieurs acteurs.
Propriétés : id, acteur courant, périmètre, historique de passage de flambeau.
Relations : rattaché à un Projet ; relais entre acteurs.

### Projet / Prestation / Mission
`explicite` (prestations, MOE/AMO) · **ERP**
Propriétés : id, habitat, type (vision / esquisse / AVP / PC / PRO / ACT / EXE / OPC / AOR / suivi agile / accompagnement / visite 4 saisons / support), statut, jalons, livrables, budget, contrat, espace client.
Relations : rattachée à un Habitat et à des Acteurs ; produit des Livrables versés à l'EDC ; met à jour l'évaluation à sa clôture.

### Livrable
`explicite` · **ERP** (EDC) + **BE** (producteur)
Propriétés : id, type (plan, design, descriptif, CCTP, esquisse, maquette, rapport d'évaluation), version, niveau de détail, périmètre, auteur.
Relations : stocké dans l'EDC ; produit par le BE, consommé par l'ERP.

### Tâche / Charge de travail / Temps
`explicite` (application de suivi des temps) · **ERP**
Propriétés : id, intervention, acteur, durée estimée/réelle, période, refacturation.
Relations : rattachée à une Prestation/Ouvrage ; alimente l'organisation et la facturation.

### Compétence / Métier permacole
`explicite` · **ERP**
Propriétés : id, métier (référentiel), compétences (savoir / savoir-faire / savoir-être), niveau de maîtrise.
Relations : référentiel des métiers ; rattachées à des Acteurs ; base de la formation et de l'ombelle compétences.

### Action d'entretien / Calendrier
`explicite` · **PG** + **ERP**
Propriétés : id, guilde/élément concerné, type (plantation, taille, greffe, récolte, amendement, ramonage, nettoyage, changement batterie...), période/saisonnalité, protocole, statut, géolocalisation.
Relations : généré par une Guilde-instance ; notifié par l'ERP/PG ; alimente le monitoring temporel.

---

## F. Échelle collective et territoriale

### Écolieu
`explicite` · **SHARED** (modélisé surtout côté ERP/PG)
Regroupement d'habitations formant un écosystème habité cohérent.
Propriétés : id, lieux-dits/bâtiments, logements, communs, activités, projet écologique partagé, montage juridique (location / SCI d'attribution / bail emphytéotique / ORE).
Relations : agrège des Habitats ; appartient à un Domaine.

### Tiers-lieu
`explicite` · **SHARED** (activités côté ERP/PG)
Lieu ressource plurifonctionnel mutualisant des espaces.
Propriétés : id, emprise bâtiments, jardin clos, parc, activités (fablab, ateliers, coworking, ferme pédagogique/expérimentale, formation, gîte/auberge, épicerie, café), usagers.
Relations : appartient à un Domaine ; coordonne wwoofers et activités associatives.

### Cercle / Gouvernance
`explicite` · **ERP** (projets collectifs)
Propriétés : id, projet/design associé, cercle parent, rôles (rapporteur, facilitateur, membres), type de décision (vertical / horizontal), statut (actif / dissous).
Relations : arborescence de cercles (copil → coproj → cercles) ; rattaché à un Projet incrémental.

### Structure (Permascop, association, Scop...)
`explicite` · **ERP** (référentiel, périmètre partiel du produit)
Propriétés : id, forme (Permascop / Scop / Scic / CAE / association / SCI), CEH (le cas échéant), rattachement Réseau Permacopia, territoire.
Relations : emploie/regroupe des Acteurs ; porte des Projets.

---

## G. Synthèse de l'affectation produit

| Domaine d'entités | PG | ERP | BE | Commentaire |
| --- | --- | --- | --- | --- |
| Habitat, Terrain, Zone | consult. | oui | oui | référentiel partagé, créé au design |
| Guilde-modèle (catalogue) | oui | oui | oui (IA) | cœur de PG et du moteur de design BE |
| Guilde-instance géolocalisée | oui | oui | oui | suivi terrain PG, supervision ERP |
| Espèce/Variété, Animal | oui | oui | oui | catalogue partagé |
| Élément, Fonction/Besoin/Contrainte, Relation, Flux | partiel | oui | oui | analyse fonctionnelle = cœur BE |
| Ouvrage, Descriptif technique, Lot, Matériau | non | oui | oui | conception BE, réalisation/suivi ERP |
| Vision, Cycle/Étape Vobredim, Objectif SMART, Modèle | non | oui | oui | méthodologie |
| Évaluation permacole, Ombelle | affichage | oui | oui | boussole partagée |
| Indicateurs permacirculaires | non | oui | partiel | supervision ERP |
| Acteur, Projet/Prestation, Livrable, Tâche/Temps, Compétence | non | oui | non | gestion projet ERP |
| Action d'entretien / Calendrier | oui | oui | non | terrain + notifications |
| Écolieu, Tiers-lieu, Cercle, Structure | partiel | oui | non | échelle collective ERP |

Frontière de flux entre produits (telle que le livre la pose) : le **BE produit des livrables** (designs, guildes, descriptifs, évaluations) **versés dans l'EDC de l'ERP** ; **PG consomme et géolocalise les guildes-instances et leurs calendriers**, et remonte les enregistrements terrain qui alimentent le monitoring et l'inventaire naturaliste de l'ERP.
