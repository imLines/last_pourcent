# État du projet — last_pourcent

Journal d'état tenu par Muse, sous la direction de Tony.
(Historique : binôme avec Bolt.new abandonné le 2026-12-21, Bolt
crashant ; Muse reprend le projet en pleine responsabilité, UI comprise.
Stack tranchée par Tony le même jour : **Python / FastAPI**, pas Node.)

## Fait

### v0.1.0 — premier build (2026-12-21)
- Jeu complet jouable de la naissance à la mort, reconstruit d'après
  l'observation du jeu d'origine (3 vies jouées, voir `INVENTAIRE.md`) :
  naissance pondérée, 4 jauges d'héritage, 3 branches × 5 rangs,
  finance en appels clients, rue avec histogrammes avant pari, influence,
  études, quartiers, immobilier, coups durs, bilan final.
- Moteur alors en JavaScript, 14 tests verts, simulation 3 × 3 000 vies.

### Lot d'initialisation du dépôt (2026-12-21, commit `8024cc0` sur `main`)
- Moteur JS et données en `src/services/`, tests, simulation, docs.

### v0.2.0 — FastAPI, moteur Python, UI client mince
- **Portage moteur JS → Python** (`app/services/game_engine.py` +
  `game_data.py`), mêmes règles et chiffres, RNG mulberry32 à
  l'identique. Équivalence prouvée : 5 trajectoires de référence
  générées par le moteur JS rejouées état par état en Python
  (`tests/test_equivalence.py`), simulation 3 × 3 000 vies aux médianes
  strictement identiques à la v0.1.0.
- **Ancien moteur JS retiré du dépôt** (`src/services/*.js`, tests JS,
  `tools/simulate.js`, `package.json`) : remplacé par le Python, les
  vecteurs d'équivalence restent comme preuve verrouillée.
- **API FastAPI réelle** (`app/main.py`, `app/api.py`) : création de vie
  (seed serveur), reprise, choix de branche, histogrammes, actions
  idempotentes par `client_action_id` avec `409` sur incohérence,
  abandon, mini-jeu finance via actions. Seed/`rngState` jamais exposés.
- **Persistance SQLite locale** (`data/`, ignorée par git, chemin par
  `LAST_POURCENT_DB`) : vies et journal d'idempotence survivent au
  redémarrage.
- **UI client mince** (`public/`) : aucun moteur local, chaque action
  est un appel API, reprise de vie après rechargement par id stocké,
  erreurs réseau affichées proprement. Correctifs v0.1.0 : plus de grand
  vide sous la carte d'action sur mobile, delta Top qui ne passe plus à
  la ligne disgracieusement. Version v0.2.0 affichée.
- **Tests pytest** : équivalence, règles, API (idempotence, 409, seed
  absente, abandon, reprise après redémarrage simulé).

## Prochaines étapes

1. Comptes / auth pour la Classée (entraînement sans compte).
2. Classement (vies terminées vérifiées serveur) et Vie du jour.
3. Hébergement : VPS, domaine, HTTPS, sauvegardes ; PostgreSQL si le
   trafic le demande (le store est isolé dans `app/services/store.py`).
4. Alignement sur le repo du développeur d'origine s'il arrive un jour
   (chiffres exacts, branche Influence, formules).

## Décisions ouvertes

- **Périmètre d'autorisation du développeur du jeu d'origine : non
  confirmé** (code, textes, données, design, nom, usage commercial).
  Implémentation originale reconstruite d'après observation ; **pas de
  publication commerciale** tant que ce n'est pas confirmé.
- Auth classée : forme des comptes (email, pseudo seul, invitation…).
- Branche Influence, rangs supérieurs et formules exactes :
  reconstructions documentées dans `INVENTAIRE.md`.
