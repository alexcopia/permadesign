# PermaDesign — prototype v0

A professional yet fun tool for designing permaculture projects.

Prototype web de conception permacole : création de Terrains ancrés sur une carte
OpenStreetMap réelle, Scénarios, et pose d'éléments (guilde, mare, poulailler,
chemin) sur un canvas isométrique avec persistance SQLite.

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

Au premier lancement, une base `backend/permadesign.db` est créée et préchargée
avec un terrain, un scénario et des éléments de démonstration.

Tests : `.venv/bin/python -m pytest` (depuis `backend/`).

## Frontend (React + PixiJS)

Dans un second terminal :

```bash
cd frontend
npm install
npm run dev
```

Puis ouvrir http://localhost:5173 (le backend doit tourner sur le port 8000 —
le serveur de dev proxifie `/api` vers lui).

Tests : `npm test` (depuis `frontend/`).

## Types partagés

Les types TypeScript de `frontend/src/types/api.d.ts` sont générés depuis le
schéma OpenAPI du backend. Après un changement de schéma côté API :

```bash
cd backend && .venv/bin/python scripts/export_openapi.py
cd ../frontend && npm run generate:types
```

## Utilisation

- **Accueil** : liste des terrains et scénarios. « Nouveau terrain » ouvre un
  sélecteur de carte mondiale (recherche d'adresse via Nominatim, clic sur la
  carte ou saisie de coordonnées GPS).
- **Canvas** : glisser le fond pour se déplacer, molette pour zoomer, Maj +
  glisser pour tourner la vue (souris vers la droite : sens antihoraire). Choisir un
  type dans le catalogue arme le curseur de pose (la guilde propose point,
  cercle ou polygone). Entrée termine un tracé, Échap annule, Suppr supprime
  l'élément sélectionné. Glisser un élément le déplace, ses poignées éditent sa
  géométrie. Chaque action est enregistrée immédiatement.
