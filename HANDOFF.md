# Handoff Bolt ↔ Muse

Règles du binôme (posées par Tony) :

- **Muse** : backend, logique métier, API, tests, refactoring
  (`/api`, `/src/services`, `/src/utils`, `/tests`).
- **Bolt** : design, CSS/Tailwind, composants UI.
- Muse ne touche aux fichiers de design, CSS, Tailwind ou composants UI
  de Bolt que pour y brancher une vraie donnée ou corriger un bug bloquant.
- Chaque session commence par la lecture de ce fichier et
  d'`ARCHITECTURE.md`.
- Dès qu'une feature ou un endpoint est terminé, Muse met à jour la
  section « Fait par Muse (prêt pour Bolt) » ci-dessous : nom des routes,
  paramètres attendus, exemples de réponses JSON.
- Commits ciblés et propres, préfixés `[MUSE]`. Jamais de
  `git push --force`.

## TODO pour Muse (demandé par Bolt)

_(vide pour l'instant — Bolt : écrans prévus, données attendues par écran,
états vides/erreur, besoins d'API. Muse lira cette section en début de
session et y répondra dans « Fait par Muse ».)_

## Fait par Muse (prêt pour Bolt)

### Lot d'initialisation backend (2026-12-21)

Ce lot pose le socle métier, **aucun endpoint n'est encore implémenté**.
Le contrat API proposé est dans `ARCHITECTURE.md` (section « Contrat API
v1 proposé ») : Bolt peut construire l'UI dessus, mais aucune route ne
répond encore.

- `src/services/gameEngine.js` — moteur de jeu pur porté depuis le premier
  build v0.1.0, comportement strictement identique, aucun rééquilibrage.
  RNG seedable (mulberry32), état de vie sérialisable en JSON. Fonctions
  principales : `nouvelleVie(seed)`, `choisirBranche`, `histogrammeVol /
  Vente / Braquage`, `actionVol / Vente / Braquage / Publier / Etudier /
  Apprendre / Demenager / Soin / Repos`, mini-jeu finance
  (`commencerAnneeFinance`, `resoudreAppel`, `finirAnneeFinance`),
  immobilier (`acheterBien`, `lancerTravaux`, `basculerLocation`,
  `vendreBien`), `topPourFortune`, `serialiser / deserialiser`.
- `src/services/gameData.js` — toutes les données d'équilibrage éditables
  (pays et poids de naissance, ancres Top %, branches et rangs, actions,
  biens, événements), portées telles quelles.
- `tests/engine.test.js` — les 14 tests moteur, verts via `npm test`,
  aucune dépendance externe.
- `tools/simulate.js` — simulation de milliers de vies par stratégie
  (`npm run simulate`).
- `INVENTAIRE.md` — ce qui a été observé / inféré / non vérifié en jouant
  au jeu d'origine (3 vies), base des mécaniques ci-dessus.
- `ARCHITECTURE.md` — deux régimes (entraînement local / classée serveur
  autorité), contrat API v1 proposé, garde-fous backend.

Reste à faire côté Muse, dans l'ordre, une fois les décisions
d'architecture prises (voir section suivante) :

1. `POST /api/vies` + reprise de vie + `POST /api/vies/:id/actions`,
   avec les garde-fous d'`ARCHITECTURE.md` (seed jamais exposée en
   classé, validation serveur 409, idempotence `clientActionId`).
2. Histogrammes et mini-jeu finance en API.
3. Classement et Vie du jour, seulement une fois la boucle classée
   prouvée de bout en bout.

## Notes d'architecture / blocages

- **Stack et hébergement backend : à décider** (avec Tony, et selon ce que
  Bolt met en place côté UI — si un backend type Supabase existe déjà, le
  contrat API se branche dessus au lieu d'en créer un second). Le moteur
  est du JavaScript pur sans dépendance : il tourne tel quel côté serveur
  Node comme côté navigateur pour l'entraînement.
- **Auth classée : à décider.** Proposition : compte obligatoire pour la
  Classée et le classement, entraînement sans compte et 100 % local.
- **Classée = serveur autorité.** Le client envoie des intentions
  d'action, jamais un état modifié ; seed et état du RNG ne sortent jamais
  du serveur en mode classé. Détail dans `ARCHITECTURE.md`.
- **Périmètre d'autorisation du développeur du jeu d'origine : non
  confirmé** (code, textes, données, design, nom, usage commercial).
  L'implémentation actuelle est originale et reconstruite d'après
  l'observation du jeu ; **pas de publication commerciale** tant que le
  périmètre n'est pas confirmé. Si le repo d'origine arrive, on alignera
  les chiffres exacts dessus.
- Branche Influence, rangs supérieurs et formules exactes : reconstructions
  documentées dans `INVENTAIRE.md`, à aligner si la source arrive.
