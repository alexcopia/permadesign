# PermaDesign — prototype v1

A professional yet fun tool for designing permaculture projects.

Prototype web standalone de conception permacole couvrant la spécification
complète (`permadesign-spec.md`) : Terrains ancrés sur carte OpenStreetMap,
Scénarios, canvas isométrique (zones permacoles, guildes, ouvrages, flux),
évaluation permacole et export ERP. Toutes les intégrations externes autres que
le backend (moteur d'évaluation, référentiel de guildes, module de rendement,
export ERP, capture PermaGuild) sont **mockées** derrière des ports.

## Prérequis

- Python 3.12+
- Node.js 20+

## Backend (FastAPI)

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --port 8000
```

Au premier lancement : base `backend/permadesign.db` créée et préchargée
(catalogue de types, terrain de démo avec zones, guildes, flux, un ELT, une
capture terrain divergente et un rendement).

Tests : `.venv/bin/python -m pytest` (depuis `backend/`).

## Frontend (React + PixiJS)

Dans un second terminal :

```bash
cd frontend
npm install
npm run dev
```

Puis ouvrir http://localhost:5173 (le backend doit tourner sur le port 8000).

Tests : `npm test` (depuis `frontend/`).

## Types partagés

```bash
cd backend && .venv/bin/python scripts/export_openapi.py
cd ../frontend && npm run generate:types
```

## Fonctionnalités

**Canvas** — pan (glisser), zoom (molette), rotation (Maj+glisser ou clic molette+glisser), 4 paliers de
niveau de détail au zoom (lecture seule au plus éloigné, sans grille), accrochage à la
grille et aux contours de zones (Alt pour déroger), sélection multiple
(Ctrl+clic, Ctrl+glisser), mesure temps réel (surface/longueur), édition par
poignées, ajout de sommet (double-clic sur arête), suppression de sommet
(Alt+clic), lignes en mode angulaire ou courbe.

**Catalogue** (en base, éditable hors interface) — guilde, mare, récupérateur
d'eau, serre, pergola, poulailler, chemin, zones permacole/fonctionnelle,
élément libre (GNR), groupe (ELT). Chaque type porte ses primitives autorisées,
sa catégorie ERP par défaut (GLD/WRK/CMP/ELT/GNR), son schéma d'attributs typés
et son icône.

**Zones** — zones permacoles numérotées (dégradé mono-teinte, numéro toujours
affiché), zones fonctionnelles libres ; appartenance calculée par confinement du
point de référence ; divergences signalées (jamais de recalcul silencieux) ;
chevauchement de zones permacoles → proposition de zone intermédiaire avec
découpe géométrique réelle.

**Flux** — bouton « + Flux » puis clic source → destination ; distance toujours
calculée (chemin rattaché ou vol d'oiseau) ; quantités/fréquences/temps de
travail annualisés pour l'évaluation.

**Historique de géométrie** — stades esquisse / vérifié terrain conservés,
bascule globale dans l'en-tête, capture terrain simulée (mock PermaGuild),
calcul d'écart par primitive.

**Évaluation** — indicateurs légers en debounce séquencé (panneau Indicateurs),
notation permacole complète sur bouton (fleur à 12 ombelles, persistée par
scénario et couple modèle/version épinglé).

**Versions et livraisons** — versions de scénario immuables (nommées,
numérotées, consultables en lecture seule) ; livraison d'une version à l'ERP
(habitat choisi parmi ceux du designer, indice de révision, attribution de
références externes aux éléments), tracée sur la version. Réservée aux designers :
`python -m app.designers <adresse>` accorde ce droit (depuis `backend/`).

**Scénarios** — création vide (héritant des CMP du Terrain), duplication
(références externes conservées, historique non copié), bascule par
sélecteur dans l'en-tête.

**Unités** — stockage métrique canonique, affichage métrique/impérial (bascule
m/ft), taille de cellule en préréglage 40 cm / 16 in dans les paramètres du
terrain (échelle et rotation modifiables).
