# Architecture — last_pourcent

**Stack : Python / FastAPI** (décision de Tony, 2026-12-21), bare metal
en développement, pas de Docker en dev. Projet repris en pleine
responsabilité par Muse. (Historique : binôme avec Bolt.new abandonné
le même jour, Bolt crashant ; moteur d'abord en JavaScript, porté en
Python en v0.2.0 avec preuve d'équivalence.)

## Principe : le serveur est l'autorité

Le moteur de jeu (`app/services/game_engine.py`) tourne **côté serveur
uniquement**. L'interface (`public/`) est un client mince : elle envoie
des **intentions d'action** (`{"action": "vente", "params": {"mode":
"discret"}}`), jamais un état modifié, et affiche l'état complet renvoyé
par le serveur.

Pourquoi : la Classée, la Vie du jour et le classement n'ont de sens que
si le serveur calcule tout. Si le client envoyait sa fortune finale,
n'importe qui posterait « Top 0,1 % » depuis la console. Le serveur tire
la seed, exécute chaque action, et ne publiera au classement que les
vies qu'il a lui-même calculées. L'entraînement passe par la même API
(sans compte pour l'instant) : une seule boucle de jeu, un seul moteur.

## Moteur Python, portage prouvé

`game_engine.py` est le portage fidèle du moteur JS v0.1.0 : mêmes
règles, mêmes chiffres, aucun rééquilibrage, RNG mulberry32 porté à
l'identique (arithmétique 32 bits explicite). Preuves :

- `tests/test_equivalence.py` rejoue 5 trajectoires de référence
  générées par le moteur JS avant sa suppression
  (`tests/vecteurs-equivalence.json` : naissance, finance, rue/prison,
  influence, mort) et exige des états identiques étape par étape,
  `rngState` compris.
- `tools/simulate.py` (3 × 3 000 vies, mêmes bots et seeds que la
  simulation JS) donne des médianes **strictement identiques** à la
  v0.1.0 : Finance 9,09 M€ / Top 2,8 %, Rue 1,81 M€ / Top 4,3 % /
  20,4 ans de prison, Influence 7,47 M€ / Top 3,0 %.

L'ancien moteur JS (`src/services/*.js`, tests JS, `package.json`) a été
retiré du dépôt en v0.2.0, remplacé par le Python ; les vecteurs
d'équivalence restent comme preuve verrouillée.

## Contrat API implémenté (v0.2.0)

Toutes les réponses de jeu ont la même enveloppe : la vie complète en
vue filtrée, plus les événements à afficher. Exemple réel
(`POST /api/vies`, extrait) :

```json
{
  "vie": {
    "id": "7bdf08df222f489aab89985b9c32d7ea",
    "mode": "classee",
    "phase": "naissance",
    "pays": "Nigeria",
    "age": 18,
    "fortune": 0,
    "top": 76.0,
    "sante": 7,
    "envNiveau": 1
  },
  "evenements": []
}
```

| Route | Rôle |
|---|---|
| `GET /api/sante` | Statut + version |
| `GET /api/donnees` | Données d'affichage pour l'UI (branches, quartiers, prix…) |
| `POST /api/vies` `{mode}` | Crée une vie, seed tirée serveur. `mode` : `entrainement` ou `classee` |
| `GET /api/vies/{id}` | Reprend une vie (rechargement, redémarrage serveur) |
| `POST /api/vies/{id}/branche` `{branche}` | Choix de branche (rue forcée si quartier dangereux) |
| `GET /api/vies/{id}/histogramme?action=vol\|vente\|braquage&mode=&cible=` | Issues et risques avant pari, sans consommer d'année |
| `POST /api/vies/{id}/actions` `{action, params, client_action_id}` | Une intention d'action (voir ci-dessous), idempotente |
| `POST /api/vies/{id}/abandon` | Fin volontaire, bilan identique à une mort |

Actions acceptées par `POST /actions` (mêmes noms que les boutons UI) :
`commencer-annee`, `vendre` `{produit}`, `verifier`, `flair`, `passer`,
`finir-annee` (mini-jeu finance), `vol`, `preparation`, `vente`
`{mode}`, `braquage` `{cible, choix_arrestation}`, `publier`, `repos`,
`etudier` `{etude}`, `apprendre-video`, `apprendre-livre`, `demenager`
`{quartier}`, `soin` `{soin}`, `objet` `{objet}`, `acheter-carte`
`{carte}`, `carte` `{index}`, `acheter-bien` `{bien}`, `bien-travaux`,
`bien-location`, `bien-vendre` `{index}`.

La vue vie inclut des champs calculés serveur pour l'UI mince : `top`,
`salaireAnnuel`, `prixBiens`, `risqueVolActuel`.

## Garde-fous anti-triche et robustesse

1. **Seed et `rngState` jamais exposés** dans les réponses (sinon les
   issues futures se calculent à l'avance). Même traitement pour la
   qualité d'un client finance tant qu'elle n'est pas vérifiée, et le
   drapeau « toxique » des clients suivis.
2. **Validation serveur de chaque action** : phase, branche, rang,
   paramètres, fortune suffisante. Réponse `409` si l'action est
   incohérente avec l'état (double clic, deux onglets, action d'une
   autre branche, vie terminée…), `422` si le corps est mal formé,
   `404` si la vie n'existe pas.
3. **Idempotence** : chaque `POST /actions` porte un
   `client_action_id`. Un renvoi réseau rejoue la même réponse
   (`"idempotent": true`) sans consommer une deuxième année ; le même id
   avec une autre action donne `409`. Le journal d'actions est persisté,
   l'idempotence survit au redémarrage.
4. **Données d'équilibrage versionnées** : `app/services/game_data.py`
   est la source unique.
5. **Tests** : `pytest` (équivalence, règles, API) et la simulation
   doivent rester verts à chaque commit.

## Persistance

SQLite local par défaut (`data/last_pourcent.sqlite3`, ignoré par git,
chemin configurable par `LAST_POURCENT_DB`). Tables `vies` (état moteur
complet en JSON, seed côté serveur uniquement) et `actions` (journal
d'idempotence). Tout passe par `app/services/store.py` : le passage à
PostgreSQL plus tard ne touchera que cette classe.

## Structure du dépôt

```
HANDOFF.md                 journal d'état du projet
ARCHITECTURE.md            ce fichier
INVENTAIRE.md              observé / inféré / non vérifié du jeu d'origine
README.md                  lancement (Windows d'abord), tests
requirements.txt           fastapi, uvicorn (épinglés)
requirements-dev.txt       + pytest, httpx
app/
  main.py                  FastAPI, sert /api et public/
  api.py                   endpoints, validation, idempotence, vue filtrée
  services/
    game_engine.py         moteur Python, autorité
    game_data.py           données d'équilibrage éditables
    store.py               persistance SQLite
public/
  index.html               écrans en HTML lisible
  styles.css               mobile first, fond noir, grands chiffres
  ui.js                    client mince (appels API uniquement)
tests/
  test_equivalence.py      trajectoires JS vs Python, état par état
  vecteurs-equivalence.json  références générées par le moteur JS
  test_engine.py           règles du moteur
  test_api.py              création, actions, idempotence, 409, reprise
tools/
  simulate.py              simulation de vies par stratégie
data/                      SQLite local (ignoré par git)
```

## Décisions ouvertes

- Hébergement (VPS, domaine, HTTPS) et passage éventuel à PostgreSQL.
- Auth : compte obligatoire pour la Classée et le classement,
  entraînement sans compte ? (Aujourd'hui : aucun compte, les deux modes
  passent par la même API locale.)
- Classement et Vie du jour : après les comptes.
- Périmètre d'autorisation du développeur du jeu d'origine — pas de
  publication commerciale tant qu'il n'est pas confirmé.
