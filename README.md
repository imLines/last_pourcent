# last_pourcent — 1%

Simulation de vie statistique : tu nais quelque part selon les vraies
probabilités de naissance, chaque action coûte un an de vie, et ton score
« Top mondial % » bouge sous tes yeux. Trois branches de métiers
(Finance, La rue, Influence), promotions, risques chiffrés avant chaque
pari, coups durs, bilan de fin de vie.

**Stack : Python / FastAPI**, moteur de jeu en Python côté serveur
(autorité), interface client mince. Projet repris en pleine
responsabilité par Muse, sous la direction de Tony.
État du projet : `HANDOFF.md`. Architecture et contrat API :
`ARCHITECTURE.md`. Base d'observation du jeu d'origine : `INVENTAIRE.md`.

## Lancer le jeu (bare metal, pas de Docker en dev)

Prérequis : Python 3.12 ou plus.

Windows (PowerShell), à la racine du dépôt :

```powershell
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\uvicorn app.main:app --reload
```

Linux / macOS :

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --reload
```

Puis ouvrir <http://localhost:8000/>.

Les vies sont persistées en SQLite local (`data/last_pourcent.sqlite3`,
ignoré par git ; chemin configurable par la variable d'environnement
`LAST_POURCENT_DB`). Recharger la page ou redémarrer le serveur ne perd
pas la vie en cours.

## Tests et simulation

Windows (PowerShell) :

```powershell
.venv\Scripts\pip install -r requirements-dev.txt
.venv\Scripts\pytest
.venv\Scripts\python tools\simulate.py
```

Linux / macOS :

```bash
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/pytest
.venv/bin/python tools/simulate.py
```

## Où est quoi

- `app/main.py` — application FastAPI, sert l'API et l'interface.
- `app/api.py` — endpoints, validation, idempotence, vue filtrée.
- `app/services/game_engine.py` — moteur de jeu Python, autorité.
  Portage fidèle du moteur JS v0.1.0, équivalence prouvée par tests.
- `app/services/game_data.py` — toutes les données d'équilibrage éditables.
- `app/services/store.py` — persistance SQLite des vies et des actions.
- `public/` — interface client mince : `index.html` (écrans en HTML
  lisible), `styles.css`, `ui.js`. Aucun moteur local : chaque action
  est un appel API, l'état affiché est la réponse du serveur.
- `tests/` — équivalence JS→Python, règles du moteur, API.
- `tools/simulate.py` — simulation de milliers de vies par stratégie.
