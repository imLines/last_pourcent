# Architecture — last_pourcent

Document de référence du binôme Bolt ⇄ Muse. À lire en début de session,
avec `HANDOFF.md`.

## Frontières du binôme

- **Muse** : backend, logique métier, API, tests, refactoring
  (`/api`, `/src/services`, `/src/utils`, `/tests`).
- **Bolt** : design, CSS/Tailwind, composants UI.
- Muse ne touche à l'UI que pour brancher une vraie donnée ou corriger un
  bug bloquant. Commits ciblés préfixés `[MUSE]`, jamais de
  `git push --force`.

## Le point d'architecture qui décide de tout le reste

Le moteur (`src/services/gameEngine.js`) est du JavaScript pur, sans
dépendance, RNG seedable, état de vie sérialisable en JSON. Deux régimes,
à ne pas mélanger :

- **Entraînement** : peut rester 100 % local (localStorage), aucun compte,
  aucune API. Zéro coût serveur, jouable hors ligne. Le même moteur tourne
  dans le navigateur.
- **Classée / Vie du jour / classement** : le serveur doit être
  l'autorité. Si le client envoie sa fortune finale, n'importe qui peut
  poster « Top 0,1 % » depuis la console. Le serveur tire la seed,
  exécute chaque action, et ne publie au classement que les vies qu'il a
  lui-même calculées.

Conséquence pour le binôme : l'UI consomme un état de vie et envoie des
**intentions d'action** (`{ "action": "vente", "mode": "discret" }`),
jamais un état modifié. Le backend répond avec le nouvel état complet +
les événements à afficher (notification, coup dur, promotion, mort).

## Contrat API v1 proposé

Statut : **proposé, aucun endpoint encore implémenté** (lot
d'initialisation). À valider contre la stack retenue avant implémentation.

Toutes les réponses de jeu ont la même enveloppe :

```json
{
  "vie": { "id": "…", "phase": "jeu", "age": 31, "fortune": 1500000,
           "top": 4.5, "sante": 7, "branche": "rue", "rang": 1,
           "jauge": 40, "anciennete": 2, "quartier": 2 },
  "evenements": [
    { "type": "notification", "texte": "…" },
    { "type": "coupDur", "titre": "…", "texte": "…" }
  ]
}
```

| Route | Rôle | Moteur correspondant |
|---|---|---|
| `POST /api/vies` `{mode}` | Crée une vie, seed tirée serveur | `nouvelleVie(seed)` |
| `GET /api/vies/:id` | Reprend une vie en cours | `deserialiser` |
| `POST /api/vies/:id/branche` `{branche}` | Choix de branche (rue forcée si quartier dangereux) | `choisirBranche` |
| `GET /api/vies/:id/histogramme?action=vol\|vente\|braquage&…` | Issues et risques avant pari, sans consommer d'année | `histogrammeVol/Vente/Braquage` |
| `POST /api/vies/:id/actions` `{action, params, clientActionId}` | Une action = une année (vol, vente, braquage, publier, étudier, apprendre, déménager, soin, repos, achats, immobilier) | `action*`, `acheter*`, `avancerAnnee` |
| `POST /api/vies/:id/finance/appels` puis `/resoudre` `{choix}` | Mini-jeu d'appels : 3 appels/an, vérifier/flair, carnet | `commencerAnneeFinance`, `resoudreAppel`, `finirAnneeFinance` |
| `POST /api/vies/:id/abandon` | Fin volontaire, bilan identique à une mort | phase `fin` |
| `GET /api/classement?periode=jour\|semaine\|mois\|toujours` | Vies terminées vérifiées serveur uniquement | — (nouveau) |
| `GET /api/vie-du-jour` | Seed du jour, même départ pour tous | `nouvelleVie(seedDuJour)` |

## Garde-fous backend non négociables

1. **Seed et `rngState` jamais exposés au client en mode classé** (sinon
   les issues futures se calculent à l'avance). L'état renvoyé par l'API
   est une vue filtrée de l'état moteur.
2. **Toute action validée côté serveur** : phase, branche, rang, fortune
   suffisante, année non déjà consommée. Réponse `409` si l'état a bougé
   (double clic, deux onglets), avec l'état courant dans le corps.
3. **Idempotence** : chaque `POST actions` porte un `clientActionId` ; un
   renvoi réseau ne doit pas coûter deux années de vie.
4. **Données d'équilibrage versionnées** : `src/services/gameData.js` est
   la source unique ; une vie garde la version de données avec laquelle
   elle a commencé.
5. **Tests avant UI** : les 14 tests moteur (`npm test`) et la simulation
   (`npm run simulate`) doivent rester verts à chaque commit `[MUSE]`.

## Structure du dépôt

```
HANDOFF.md            coordination Bolt ⇄ Muse (lu en début de session)
ARCHITECTURE.md       ce fichier
INVENTAIRE.md         observé / inféré / non vérifié du jeu d'origine
src/services/
  gameEngine.js       moteur pur (logique métier)      — Muse
  gameData.js         données d'équilibrage éditables  — Muse
tests/
  engine.test.js      14 tests moteur, zéro dépendance — Muse
tools/
  simulate.js         simulation de vies par stratégie — Muse
api/                  endpoints (à venir)              — Muse
src/utils/            utilitaires partagés (si besoin) — Muse
(UI, CSS, Tailwind)   à venir                          — Bolt
```

## Décisions ouvertes

- Stack backend et hébergement (et articulation avec un éventuel backend
  déjà mis en place côté Bolt, ex. Supabase).
- Auth : compte obligatoire pour la Classée, entraînement sans compte ?
- Périmètre d'autorisation du développeur du jeu d'origine — pas de
  publication commerciale tant qu'il n'est pas confirmé.
