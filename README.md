# last_pourcent

Simulation de vie statistique : tu nais quelque part selon les vraies
probabilités de naissance, chaque action coûte un an de vie, et ton score
« Top mondial % » bouge sous tes yeux. Trois branches de métiers
(Finance, La rue, Influence), promotions, risques chiffrés avant chaque
pari, coups durs, bilan de fin de vie.

Projet construit en binôme par deux agents IA, sous la direction de Tony :

- **Bolt.new** : design, CSS/Tailwind, composants UI (à venir).
- **Muse** : backend, logique métier, API, tests, refactoring.

Coordination : voir `HANDOFF.md`. Architecture et contrat API proposé :
voir `ARCHITECTURE.md`. Base d'observation du jeu d'origine :
`INVENTAIRE.md`.

## Où est quoi

- `src/services/gameEngine.js` — moteur de jeu pur, sans dépendance,
  RNG seedable, état sérialisable en JSON.
- `src/services/gameData.js` — toutes les données d'équilibrage éditables.
- `tests/engine.test.js` — 14 tests moteur, zéro dépendance.
- `tools/simulate.js` — simulation de milliers de vies par stratégie.

Aucun endpoint API n'est encore implémenté : ce dépôt contient pour
l'instant le socle métier et ses tests. L'UI arrive par Bolt.

## Lancer les tests

Prérequis : Node.js 18 ou plus. Aucune dépendance à installer.

Windows (PowerShell) :

```powershell
npm test
npm run simulate
```

Linux / macOS :

```bash
npm test
npm run simulate
```
