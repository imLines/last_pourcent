"""game_engine.py — Moteur pur du jeu, autorité côté serveur (FastAPI).

Portage fidèle du moteur JS v0.1.0 (gameEngine.js) : mêmes règles, mêmes
chiffres, aucun rééquilibrage. L'équivalence est prouvée par
tests/test_equivalence.py contre des trajectoires de référence générées
par le moteur JS avant sa suppression (tests/vecteurs-equivalence.json).

Aucun accès réseau ni base : l'état d'une vie est un dict sérialisable en
JSON, avec les mêmes clés que le moteur JS d'origine. RNG mulberry32
porté à l'identique (arithmétique 32 bits explicite) : l'état du
générateur vit dans la partie, une vie sauvegardée/rechargée continue
exactement la même suite. En mode classé, seed et rngState ne doivent
jamais être exposés au client (voir ARCHITECTURE.md).
"""

import math
import re

from .game_data import GAME_DATA as DATA

MASK32 = 0xFFFFFFFF


# ---------- RNG seedable (mulberry32, identique au JS) ----------
def _imul(a: int, b: int) -> int:
    """Math.imul : multiplication 32 bits, résultat non signé ici."""
    return (a & MASK32) * (b & MASK32) & MASK32


def rng_next(state: dict) -> float:
    state["rngState"] = (state["rngState"] + 0x6D2B79F5) & MASK32
    t = state["rngState"]
    t = _imul(t ^ (t >> 15), t | 1)
    # JS : t ^= t + Math.imul(t ^ (t >>> 7), t | 61)  (conversion int32)
    t = (t ^ ((t + _imul(t ^ (t >> 7), t | 61)) & MASK32)) & MASK32
    return ((t ^ (t >> 14)) & MASK32) / 4294967296


def _rand(state, mini, maxi):
    return mini + rng_next(state) * (maxi - mini)


def _rand_int(state, mini, maxi):
    return math.floor(_rand(state, mini, maxi + 1))


def _chance(state, proba):
    return rng_next(state) < proba


def _clamp(v, mini, maxi):
    return max(mini, min(maxi, v))


def _arrondi(v):
    """Math.round : arrondi vers +infini à ,5 (pas l'arrondi bancaire)."""
    return math.floor(v + 0.5)


def _fmt_nombre(v) -> str:
    """Number.toLocaleString('fr-FR') : groupes séparés par U+202F."""
    return f"{_arrondi(v):,}".replace(",", " ")


# ---------- Top mondial % : interpolation logarithmique entre ancres ----------
def top_pour_fortune(fortune) -> float:
    a = DATA["ancresTop"]
    if fortune <= a[0]["fortune"]:
        return a[0]["top"]
    if fortune >= a[-1]["fortune"]:
        return a[-1]["top"]
    for i in range(len(a) - 1):
        if a[i]["fortune"] <= fortune <= a[i + 1]["fortune"]:
            # échelle log décalée pour traverser le zéro sans rupture
            x = math.log10(fortune + 100001)
            x0 = math.log10(a[i]["fortune"] + 100001)
            x1 = math.log10(a[i + 1]["fortune"] + 100001)
            t = 0 if x1 == x0 else (x - x0) / (x1 - x0)
            return a[i]["top"] + t * (a[i + 1]["top"] - a[i]["top"])
    return a[-1]["top"]


# ---------- Naissance ----------
def _tirer_pays(state):
    total = sum(p["poids"] for p in DATA["pays"])
    r = rng_next(state) * total
    for p in DATA["pays"]:
        r -= p["poids"]
        if r <= 0:
            return p
    return DATA["pays"][-1]


def _tirer_jauge(state, tier, biais=0):
    centre = 1.35 + (tier - 1) * 0.5 + (biais or 0)
    v = centre + (rng_next(state) + rng_next(state) - 1) * 1.4
    return _clamp(_arrondi(v), 1, 4)


def _tirer_environnement(state, tier):
    v = tier + 0.4 + (rng_next(state) + rng_next(state) - 1) * 1.35
    return _clamp(_arrondi(v), 1, 5)


def nouvelle_vie(seed: int, options: dict | None = None) -> dict:
    options = options or {}
    seed = seed & MASK32
    state = {
        "version": 1,
        "rngState": seed or 1,
        "seed": seed,
        "phase": "naissance",  # naissance -> choixBranche -> jeu -> fin
        "pays": None, "mental": 2, "savoir": 2, "santeTrait": 2, "envNiveau": 3,
        "rarete": 50,
        "age": 18, "sante": 8, "stress": 0, "fortune": 0,
        "topDepart": 76,
        "branche": None, "rang": 0, "anciennete": 0, "jauge": 0, "audience": 0,
        "quartier": 2,  # index environnements/quartiers (0..4)
        "clients": [], "biens": [], "objets": [], "cartes": [],  # cartes: {id, utilisee}
        "etudes": {}, "etudeEnCours": None,  # {id, anneesRestantes}
        "appelsRestants": 0, "appelEnCours": None, "financeEnCours": False,
        "verifGratuite": True, "flairRestant": 2,
        "risqueVol": 10, "vols": 0, "preparation": 0, "police": 0, "rivalite": 0,
        "situation": None,  # {type: "police"|"favorable", annees: 1}
        "krach": False, "marcheImmo": 1,
        "effetTemporaire": None,  # {multGains, annees}
        "dette": 0,
        "historique": [], "journal": [], "notification": None, "coupDur": None,
        "anneesPrison": 0, "mort": False, "causeMort": None,
        "prochainDeclinAge": 999,
    }
    pays = None
    if options.get("pays"):
        pays = next((p for p in DATA["pays"] if p["nom"] == options["pays"]), None)
    if pays is None:
        pays = _tirer_pays(state)
    state["pays"] = pays["nom"]
    state["mental"] = options.get("mental") or _tirer_jauge(state, pays["tier"], 0)
    state["savoir"] = options.get("savoir") or _tirer_jauge(state, pays["tier"], 0.1)
    state["santeTrait"] = options.get("santeTrait") or _tirer_jauge(state, pays["tier"], 0.2)
    state["envNiveau"] = options.get("envNiveau") or _tirer_environnement(state, pays["tier"])
    env = DATA["environnements"][state["envNiveau"] - 1]
    state["quartier"] = state["envNiveau"] - 1
    state["age"] = DATA["ageDepartParSavoir"][state["savoir"] - 1]
    state["sante"] = DATA["santeParTrait"][state["santeTrait"] - 1]
    state["fortune"] = env["fortuneDepart"]
    state["topDepart"] = top_pour_fortune(state["fortune"])
    # Rareté globale : combinaison pays rare + traits élevés (0..100, bas = rare)
    part_pays = pays["poids"]  # % des naissances
    score_traits = (state["mental"] + state["savoir"] + state["santeTrait"]
                    + min(4, state["envNiveau"])) / 16
    state["rarete"] = _clamp(_arrondi(100 - score_traits * 70
                                      - max(0, 8 - part_pays) * 2), 1, 99)
    state["prochainDeclinAge"] = DATA["evenements"]["ageVieillesse"] + (state["santeTrait"] - 2) * 2
    # Cartes réseau de départ selon environnement
    ids_cartes = ["avocat", "banquier", "journaliste"]
    for i in range(env["cartes"]):
        state["cartes"].append({"id": ids_cartes[i % 3], "utilisee": False})
    state["historique"].append({"age": state["age"], "fortune": state["fortune"],
                                 "top": state["topDepart"]})
    _journal(state, f"Né en {pays['nom']} — {env['nom'].lower()}, "
                    f"{format_euros(state['fortune'])} en poche.")
    return state


def format_euros(v) -> str:
    signe = "−" if v < 0 else ""
    a = abs(_arrondi(v))
    if a >= 1000000:
        txt = f"{a / 1000000:.{1 if a >= 10000000 else 2}f}"
        txt = re.sub(r"\.?0+$", "", txt).replace(".", ",")
        return f"{signe}{txt} M€"
    if a >= 10000:
        txt = re.sub(r"\.0$", "", f"{a / 1000:.1f}").replace(".", ",")
        return f"{signe}{txt} k€"
    return signe + re.sub(r"\B(?=(\d{3})+(?!\d))", " ", str(a)) + " €"


def _journal(state, texte):
    state["journal"].insert(0, {"age": state["age"], "texte": texte})
    del state["journal"][80:]


def _notifier(state, texte):
    state["notification"] = texte
    _journal(state, texte)


def _coup_dur(state, titre, texte):
    state["coupDur"] = {"titre": titre, "texte": texte}
    _journal(state, f"{titre} — {texte}")


def _mult_quartier(state):
    return DATA["quartiers"][state["quartier"]]["mult"]


def _a_objet(state, objet_id):
    return objet_id in state["objets"]


def _a_etudes(state, etude_id):
    return bool(state["etudes"].get(etude_id))


def _mult_gains(state):
    m = _mult_quartier(state)
    if state["situation"] and state["situation"]["type"] == "favorable":
        m *= 2
    if state["effetTemporaire"]:
        m *= state["effetTemporaire"]["multGains"]
    return m


def choisir_branche(state, branche):
    env = DATA["environnements"][state["envNiveau"] - 1]
    if env["rueForcee"]:
        branche = "rue"
    state["branche"] = branche
    state["rang"] = 0
    state["anciennete"] = 0
    state["jauge"] = 0 if branche == "influence" else 10
    state["audience"] = 120 if branche == "influence" else 0
    state["phase"] = "jeu"
    _journal(state, f"Débuts : {DATA['branches'][branche]['rangs'][0]['nom']}.")
    return state


# ---------- Avancement d'une année (cœur commun) ----------
def avancer_annee(state, resume=None):
    if state["mort"]:
        return state
    state["age"] += 1
    state["anciennete"] += 1

    # Revenus passifs : clients (~1 % du portefeuille), loyers
    passif = 0
    for c in state["clients"]:
        passif += c["portefeuille"] * 0.01
    for b in state["biens"]:
        if b["loue"] and b["travauxRestants"] == 0:
            passif += b["valeur"] * DATA["rendementLocatif"]
        if b["travauxRestants"] > 0:
            b["travauxRestants"] -= 1
            if b["travauxRestants"] == 0:
                b["valeur"] = _arrondi(b["prixAchat"] * DATA["plusValueTravaux"])
                _notifier(state, f"Travaux terminés : {b['nom']} vaut {format_euros(b['valeur'])}.")
    # Coût de la vie : dépenses annuelles + train de vie proportionnel au patrimoine
    depenses = _arrondi(5000 * _mult_quartier(state)
                         + max(0, state["fortune"] - 500000) * 0.02)
    if state["fortune"] > 0:
        state["fortune"] -= min(depenses, state["fortune"] + 20000)
        _journal(state, f"Coût de la vie : −{format_euros(depenses)}.")
    if passif > 0:
        state["fortune"] += _arrondi(passif)
        _journal(state, f"Revenus passifs : +{format_euros(passif)} (clients + loyers).")
    # Remboursement dette banquier : 20 % des gains positifs de l'année
    if state["dette"] > 0 and resume and resume.get("gain", 0) > 0:
        remb = min(state["dette"], _arrondi(resume["gain"] * 0.2))
        state["dette"] -= remb
        state["fortune"] -= remb
        if remb > 0:
            _journal(state, f"Remboursement emprunt : −{format_euros(remb)} "
                            f"(reste {format_euros(state['dette'])}).")
    # Clients : départ après 10 ans, ou produit toxique découvert
    clients_restants = []
    for c in state["clients"]:
        c["annees"] += 1
        if c["toxique"] and _chance(state, 0.35):
            remboursement = c["commission"] * 2
            state["fortune"] -= remboursement
            state["jauge"] = _clamp(state["jauge"] - 12, 0, 100)
            _coup_dur(state, "Produit toxique découvert",
                      f"Un client exige {format_euros(remboursement)} "
                      "(2× la commission) et claque la porte.")
            continue
        if c["annees"] >= 10:
            _journal(state, "Un client fidèle depuis 10 ans part à la retraite.")
            continue
        clients_restants.append(c)
    state["clients"] = clients_restants
    # Médecine : +1 santé tous les 5 ans
    if _a_etudes(state, "medecine") and state["age"] % 5 == 0 and state["sante"] < 10:
        state["sante"] += 1
        _notifier(state, f"Médecine : +1 santé ({state['sante']}/10).")
    # Vieillesse
    if state["age"] >= state["prochainDeclinAge"]:
        state["sante"] -= 1
        intervalle = 5 if state["santeTrait"] >= 4 else 2 if state["santeTrait"] <= 1 else 3
        state["prochainDeclinAge"] = state["age"] + intervalle
        _notifier(state, f"Le corps fatigue : santé {max(0, state['sante'])}/10.")
    # Stress excessif
    if state["stress"] >= 10:
        state["sante"] -= 1
        state["stress"] = 5
        _coup_dur(state, "Burn-out", "Le stress te rattrape : −1 santé. Repose-toi.")
    state["stress"] = max(0, state["stress"] - 1)
    if state["branche"] == "finance":
        state["jauge"] = _clamp(state["jauge"] - 2, 0, 100)
    state["police"] = max(0, state["police"] - 8)
    state["rivalite"] = max(0, state["rivalite"] - 8)
    if state["effetTemporaire"]:
        state["effetTemporaire"]["annees"] -= 1
        if state["effetTemporaire"]["annees"] <= 0:
            state["effetTemporaire"] = None
    if state["situation"]:
        state["situation"]["annees"] -= 1
        if state["situation"]["annees"] <= 0:
            state["situation"] = None
    _evenements_annuels(state)
    _verifier_promotion(state)
    state["historique"].append({"age": state["age"], "fortune": state["fortune"],
                                 "top": top_pour_fortune(state["fortune"])})
    _verifier_mort(state, resume.get("causeRisque") if resume else None)
    return state


def _evenements_annuels(state):
    ev = DATA["evenements"]
    state["krach"] = False
    if _chance(state, ev["probaKrach"]):
        state["krach"] = True
        state["marcheImmo"] = 0.62
        perte_clients = 0
        perte_fortune = 0
        for c in state["clients"]:
            p = c["portefeuille"] * _rand(state, 0.15, 0.4)
            c["portefeuille"] -= p
            perte_clients += p
        if state["fortune"] > 20000:
            perte_fortune = _arrondi(state["fortune"] * _rand(state, 0.05, 0.18))
            state["fortune"] -= perte_fortune
        _coup_dur(state, "Krach", "Les marchés plongent, l'immobilier est bradé."
                  + (f" Ta fortune : −{format_euros(perte_fortune)}." if perte_fortune > 0 else "")
                  + (f" Portefeuilles clients : −{format_euros(perte_clients)}."
                     if perte_clients > 0 else ""))
    else:
        state["marcheImmo"] = _clamp(state["marcheImmo"] + _rand(state, -0.06, 0.1), 0.8, 1.45)
    if state["age"] >= 35 and _chance(state, ev["probaMaladie"]):
        state["sante"] -= 1
        _coup_dur(state, "Maladie",
                  f"Une année difficile : −1 santé ({max(0, state['sante'])}/10).")
    if not state["situation"] and _chance(state, ev["probaSituation"]):
        if _chance(state, 0.5):
            state["situation"] = {"type": "police", "annees": 1}
            _notifier(state, "Opération de police dans le secteur : peines doublées cette année.")
        else:
            state["situation"] = {"type": "favorable", "annees": 1}
            _notifier(state, "Coin favorable : gains ×2 cette année.")


def _verifier_mort(state, cause_risque=None):
    if state["mort"]:
        return
    mortalite = 0.5 if state["age"] >= 95 else 0.22 if state["age"] >= 85 \
        else 0.08 if state["age"] >= 75 else 0
    if state["sante"] <= 0 or (mortalite > 0 and _chance(state, mortalite)):
        state["sante"] = max(0, state["sante"])
        state["mort"] = True
        state["phase"] = "fin"
        state["causeMort"] = cause_risque or ("Vieillesse" if state["age"] >= 75
                                              else "Santé épuisée")
        _journal(state, f"Fin de vie à {state['age']} ans — {state['causeMort']}.")


def _verifier_promotion(state):
    if not state["branche"]:
        return
    rangs = DATA["branches"][state["branche"]]["rangs"]
    actuel = rangs[state["rang"]]
    if not actuel["req"]:
        return
    jauge = state["audience"] if state["branche"] == "influence" else state["jauge"]
    if state["anciennete"] >= actuel["req"]["anciennete"] and jauge >= actuel["req"]["jauge"]:
        state["rang"] += 1
        state["anciennete"] = 0
        _coup_dur(state, "Promotion", f"Tu deviens {rangs[state['rang']]['nom']}.")


# ---------- Finance ----------
def salaire_annuel(state):
    rang = DATA["branches"]["finance"]["rangs"][state["rang"]]
    return _arrondi(rang["salaire"] * min(1.35, 1.03 ** state["anciennete"])
                    * _mult_quartier(state))


def commencer_annee_finance(state):
    state["financeEnCours"] = True
    state["appelsRestants"] = 3
    state["verifGratuite"] = True
    state["flairRestant"] = 3 if _a_etudes(state, "finance") else 2
    state["appelEnCours"] = _generer_appel(state)
    return state


def _generer_appel(state):
    qualites = ["sain", "sain", "neutre", "neutre", "toxique"]
    qualite = qualites[_rand_int(state, 0, len(qualites) - 1)]
    produits = []
    for _ in range(2):
        produits.append({
            "rendementPromis": _arrondi(_rand(state, 4, 28 if qualite == "toxique" else 16)),
            "commission": _arrondi(_rand(state, 250, 1400) * (1 + state["rang"] * 0.9)
                                   * _mult_quartier(state)
                                   * (1.2 if _a_objet(state, "costume") else 1)),
            "portefeuille": _arrondi(_rand(state, 6000, 70000) * (1 + state["rang"] * 0.8)),
        })
    return {"qualite": qualite, "produits": produits, "revele": False, "indiceFlair": None}


def resoudre_appel(state, choix):
    """choix : {type: verifier|flair|vendre|passer, produit: 0|1}"""
    appel = state["appelEnCours"]
    if not appel:
        return state
    if choix["type"] == "verifier":
        if not state["verifGratuite"]:
            state["stress"] += 1
        state["verifGratuite"] = False
        appel["revele"] = True
        _journal(state, f"Vérification : client {appel['qualite']}.")
        return state
    if choix["type"] == "flair":
        if state["flairRestant"] <= 0:
            return state
        state["flairRestant"] -= 1
        juste = _chance(state, 0.6)
        qualites = ["sain", "neutre", "toxique"]
        appel["indiceFlair"] = appel["qualite"] if juste else \
            [q for q in qualites if q != appel["qualite"]][_rand_int(state, 0, 1)]
        _journal(state, f"Flair (60 % fiable) : ce client semble {appel['indiceFlair']}.")
        return state
    if choix["type"] == "vendre":
        p = appel["produits"][choix.get("produit") or 0]
        state["fortune"] += p["commission"]
        cap = DATA["branches"]["finance"]["rangs"][state["rang"]]["clientsMax"]
        if len(state["clients"]) < cap:
            state["clients"].append({"portefeuille": p["portefeuille"],
                                      "commission": p["commission"],
                                      "toxique": appel["qualite"] == "toxique",
                                      "annees": 0})
        else:
            _journal(state, f"Carnet plein ({cap}) : commission encaissée, client non suivi.")
        if appel["qualite"] == "sain":
            state["jauge"] = _clamp(state["jauge"] + 3, 0, 100)
        elif appel["qualite"] == "neutre":
            state["jauge"] = _clamp(state["jauge"] + 1, 0, 100)
        else:
            state["jauge"] = _clamp(state["jauge"] - 4, 0, 100)
        _journal(state, f"Vente conclue : +{format_euros(p['commission'])} de commission.")
    else:
        _journal(state, "Client passé.")
    state["appelsRestants"] -= 1
    state["appelEnCours"] = _generer_appel(state) if state["appelsRestants"] > 0 else None
    return state


def finir_annee_finance(state):
    salaire = salaire_annuel(state)
    state["fortune"] += salaire
    state["appelsRestants"] = 0
    state["appelEnCours"] = None
    state["financeEnCours"] = False
    _notifier(state, f"Année bouclée : salaire +{format_euros(salaire)}.")
    return avancer_annee(state, {"gain": salaire})


# ---------- La rue ----------
def histogramme_vol(state):
    prison = _clamp(state["risqueVol"] - state["preparation"] * 3
                    - (2 if _a_objet(state, "moto") else 0), 3, 60)
    echec = 20
    reste = 100 - prison - echec
    return [
        {"label": "Prison 1 an", "proba": prison, "type": "prison"},
        {"label": "Échec, rien", "proba": echec, "type": "echec"},
        {"label": "Petit butin", "proba": reste * 0.5, "type": "gain", "gain": 400},
        {"label": "Bon butin", "proba": reste * 0.32, "type": "gain", "gain": 1500},
        {"label": "Gros coup", "proba": reste * 0.18, "type": "gain", "gain": 5000},
    ]


def _tirer_issue(state, issues):
    r = rng_next(state) * 100
    for issue in issues:
        r -= issue["proba"]
        if r <= 0:
            return issue
    return issues[-1]


def _aller_en_prison(state, annees, choix_arrestation=None):
    # Carte avocat : annule la peine (si activée avant, flag avocatArme)
    if state.get("avocatArme"):
        state["avocatArme"] = False
        _coup_dur(state, "Avocat providentiel",
                  "Ton avocat fait annuler la peine. Tu ressors libre.")
        return avancer_annee(state, {"gain": 0})
    if choix_arrestation == "donner":
        annees = max(1, math.ceil(annees / 2))
    if state["situation"] and state["situation"]["type"] == "police":
        annees *= 2
    state["anneesPrison"] += annees
    if not _a_etudes(state, "droit"):
        state["sante"] -= 1
    if choix_arrestation == "assumer":
        state["jauge"] = _clamp(state["jauge"] + 15, 0, 100)
    elif choix_arrestation == "donner":
        state["jauge"] = _clamp(state["jauge"] - 20, 0, 100)
    else:
        state["jauge"] = _clamp(state["jauge"] - 10, 0, 100)
    _coup_dur(state, "Prison",
              f"{annees} an{'s' if annees > 1 else ''} derrière les barreaux"
              + (", santé préservée grâce au droit." if _a_etudes(state, "droit")
                 else ", santé −1."))
    for _ in range(annees):
        if state["mort"]:
            break
        # le temps avance d'un coup, sans revenus d'activité
        avancer_annee(state, {"gain": 0, "causeRisque": "Mort en prison"})
    return state


def action_vol(state):
    issue = _tirer_issue(state, histogramme_vol(state))
    state["vols"] += 1
    state["risqueVol"] = _clamp(state["risqueVol"] + 2, 10, 45)
    state["preparation"] = 0
    if issue["type"] == "prison":
        return _aller_en_prison(state, 1, None)
    if issue["type"] == "echec":
        _notifier(state, f"Vol raté, rien gagné. Le risque monte ({state['risqueVol']} %).")
        return avancer_annee(state, {"gain": 0})
    gain = _arrondi(issue["gain"] * _mult_gains(state) * _rand(state, 0.7, 1.4))
    state["fortune"] += gain
    state["jauge"] = _clamp(state["jauge"] + 7, 0, 100)
    _notifier(state, f"Vol réussi : +{format_euros(gain)}. Risque futur {state['risqueVol']} %.")
    return avancer_annee(state, {"gain": gain})


def action_preparation(state):
    state["preparation"] = min(3, state["preparation"] + 1)
    _notifier(state, "Année de préparation : risque de prison réduit "
                     f"(niveau {state['preparation']}).")
    return avancer_annee(state, {"gain": 0})


def _mode_vente(mode_id):
    return next(m for m in DATA["modesVente"] if m["id"] == mode_id)


def histogramme_vente(state, mode_id):
    mode = _mode_vente(mode_id)
    prison = _clamp(mode["prison"] + state["police"] * 0.05
                    - (2 if _a_objet(state, "moto") else 0), 0, 60)
    reste = 100 - prison
    return [
        {"label": "Prison", "proba": prison, "type": "prison"},
        {"label": "Année calme", "proba": reste * 0.45, "type": "gain", "mult": 0.7},
        {"label": "Bonne année", "proba": reste * 0.38, "type": "gain", "mult": 1.1},
        {"label": "Année en or", "proba": reste * 0.17, "type": "gain", "mult": 1.9},
    ]


def action_vente(state, mode_id):
    mode = _mode_vente(mode_id)
    if mode["id"] == "rien":
        _notifier(state, "Année discrète, aucun revenu de rue.")
        return avancer_annee(state, {"gain": 0})
    issue = _tirer_issue(state, histogramme_vente(state, mode_id))
    state["police"] = _clamp(state["police"] + (22 if mode["id"] == "afond"
                                                else 13 if mode["id"] == "normal" else 6), 0, 100)
    state["rivalite"] = _clamp(state["rivalite"] + (18 if mode["id"] == "afond" else 8), 0, 100)
    if issue["type"] == "prison":
        return _aller_en_prison(state, 2 if state["rang"] >= 2 else 1, None)
    base = mode["gainBase"] * (1 + state["rang"] * 0.85)
    gain = _arrondi(base * issue["mult"] * _mult_gains(state) * _rand(state, 0.85, 1.2))
    state["fortune"] += gain
    state["jauge"] = _clamp(state["jauge"] + (9 if mode["id"] == "afond" else 6), 0, 100)
    _notifier(state, f"Vente ({mode['nom'].lower()}) : +{format_euros(gain)}.")
    return avancer_annee(state, {"gain": gain})


def _cible_braquage(cible_id):
    return next(c for c in DATA["ciblesBraquage"] if c["id"] == cible_id)


def histogramme_braquage(state, cible_id):
    c = _cible_braquage(cible_id)
    prison = _clamp(c["prison"] + state["police"] * 0.05
                    - (2 if _a_objet(state, "moto") else 0), 2, 80)
    reste = 100 - prison
    return [
        {"label": f"Prison {c['anneesPrison']} ans", "proba": prison, "type": "prison"},
        {"label": "Butin correct", "proba": reste * 0.55, "type": "gain", "part": 0.45},
        {"label": "Gros butin", "proba": reste * 0.32, "type": "gain", "part": 0.8},
        {"label": "Coup parfait", "proba": reste * 0.13, "type": "gain", "part": 1},
    ]


def action_braquage(state, cible_id, choix_arrestation=None):
    c = _cible_braquage(cible_id)
    issue = _tirer_issue(state, histogramme_braquage(state, cible_id))
    state["police"] = _clamp(state["police"] + 25, 0, 100)
    if issue["type"] == "prison":
        return _aller_en_prison(state, c["anneesPrison"],
                                (choix_arrestation or "assumer")
                                if state["rang"] >= 3 else None)
    gain = _arrondi(_rand(state, c["gainMin"], c["gainMax"]) * issue["part"]
                    * _mult_gains(state))
    state["fortune"] += gain
    state["jauge"] = _clamp(state["jauge"] + 10, 0, 100)
    _coup_dur(state, "Braquage réussi", f"{c['nom']} : +{format_euros(gain)} en une nuit.")
    return avancer_annee(state, {"gain": gain})


# ---------- Influence (reconstruction originale) ----------
def action_publier(state):
    plafond = 8000000
    croissance = _rand(state, 0.03, 0.3) \
        * (1.6 if _a_etudes(state, "communication") else 1) \
        * (1.3 if _a_objet(state, "studio") else 1) \
        * max(0.02, 1 - state["audience"] / plafond)
    nouveaux = _arrondi(state["audience"] * croissance
                        + _rand(state, 200, 4000) * (1 + state["rang"]))
    bad_buzz = _chance(state, 0.12)
    if bad_buzz and state.get("journalisteArme"):
        state["journalisteArme"] = False
        bad_buzz = False
        _notifier(state, "Ton journaliste étouffe un bad buzz naissant.")
    if bad_buzz:
        perte = _arrondi(state["audience"] * _rand(state, 0.15, 0.4))
        state["audience"] = max(50, state["audience"] - perte)
        _coup_dur(state, "Bad buzz",
                  f"Une vidéo dérape : −{_fmt_nombre(perte)} abonnés.")
    else:
        state["audience"] = min(8000000, state["audience"] + nouveaux)
    revenus = _arrondi(state["audience"] * _rand(state, 0.02, 0.06) * _mult_gains(state)
                       * (1.8 if state["rang"] >= 2 else 1))
    state["fortune"] += revenus
    state["jauge"] = state["audience"]
    _notifier(state, f"Publications de l'année : {_fmt_nombre(state['audience'])} abonnés, "
                     f"+{format_euros(revenus)}.")
    return avancer_annee(state, {"gain": revenus})


# ---------- Apprendre / outils ----------
def action_etudier(state, etude_id):
    if _a_etudes(state, etude_id):
        return state
    if not state["etudeEnCours"] or state["etudeEnCours"]["id"] != etude_id:
        duree = DATA["dureeEtudesAmbitieux"] if state["mental"] >= 4 else DATA["dureeEtudes"]
        state["etudeEnCours"] = {"id": etude_id, "anneesRestantes": duree}
    state["etudeEnCours"]["anneesRestantes"] -= 1
    if state["etudeEnCours"]["anneesRestantes"] <= 0:
        state["etudes"][etude_id] = True
        nom = next(e for e in DATA["etudes"] if e["id"] == etude_id)["nom"]
        state["etudeEnCours"] = None
        _coup_dur(state, "Diplôme", f"Études de {nom} terminées.")
    else:
        _notifier(state, "Année d'études bouclée, encore "
                         f"{state['etudeEnCours']['anneesRestantes']} an(s).")
    return avancer_annee(state, {"gain": 0})


def action_apprendre(state, type_):
    if type_ == "video":
        if state["fortune"] < 200:
            _notifier(state, "Pas assez d'argent pour la formation vidéo (200 €).")
            return state
        state["fortune"] -= 200
        state["effetTemporaire"] = {"multGains": 1.25, "annees": 1}
        _notifier(state, "Formation vidéo : gains +25 % l'année prochaine.")
    else:
        if state["fortune"] < 600:
            _notifier(state, "Pas assez d'argent pour les livres (600 €).")
            return state
        state["fortune"] -= 600
        if state["branche"] == "influence":
            state["audience"] = _arrondi(state["audience"] * 1.15)
        else:
            state["jauge"] = _clamp(state["jauge"] + 5, 0, 100)
        state["stress"] = max(0, state["stress"] - 2)
        _notifier(state, "Année de lecture : jauge en hausse, stress en baisse.")
    return avancer_annee(state, {"gain": 0})


def action_demenager(state, quartier_index):
    q = DATA["quartiers"][quartier_index]
    if quartier_index == state["quartier"]:
        return state
    if state["fortune"] < q["prix"]:
        _notifier(state, f"Déménagement impossible : il faut {format_euros(q['prix'])}.")
        return state
    state["fortune"] -= q["prix"]
    state["quartier"] = quartier_index
    _notifier(state, f"Nouveau départ : {q['nom']} "
                     f"(gains ×{str(q['mult']).replace('.', ',')}).")
    return avancer_annee(state, {"gain": 0})


def action_soin(state, soin_id):
    s = next(x for x in DATA["soins"] if x["id"] == soin_id)
    if state["fortune"] < s["prix"]:
        _notifier(state, f"Pas assez d'argent ({format_euros(s['prix'])}).")
        return state
    state["fortune"] -= s["prix"]
    state["sante"] = _clamp(state["sante"] + s["sante"], 0, 10)
    state["stress"] = _clamp(state["stress"] + s["stress"], 0, 12)
    _notifier(state, f"{s['nom']} : santé {state['sante']}/10.")
    if s["annee"]:
        return avancer_annee(state, {"gain": 0})
    return state


def action_repos(state):
    state["stress"] = max(0, state["stress"] - 4)
    if _chance(state, 0.4) and state["sante"] < 10:
        state["sante"] += 1
    _notifier(state, f"Année de repos. Santé {state['sante']}/10, stress {state['stress']}.")
    return avancer_annee(state, {"gain": 0})


def acheter_objet(state, objet_id):
    o = next((x for x in DATA["boutique"] if x["id"] == objet_id), None)
    if not o or _a_objet(state, objet_id) or state["fortune"] < o["prix"]:
        return state
    state["fortune"] -= o["prix"]
    state["objets"].append(objet_id)
    if objet_id == "montre" and state["branche"] != "influence":
        state["jauge"] = _clamp(state["jauge"] + 5, 0, 100)
    _notifier(state, f"Acheté : {o['nom']} ({o['effet']}).")
    return state


def acheter_carte(state, carte_id):
    c = next((x for x in DATA["cartes"] if x["id"] == carte_id), None)
    prix = 4000
    if not c or state["fortune"] < prix:
        return state
    state["fortune"] -= prix
    state["cartes"].append({"id": carte_id, "utilisee": False})
    _notifier(state, f"Carte réseau ajoutée : {c['nom']}.")
    return state


def activer_carte(state, index):
    if index < 0 or index >= len(state["cartes"]):
        return state
    carte = state["cartes"][index]
    if carte["utilisee"]:
        return state
    definition = next(x for x in DATA["cartes"] if x["id"] == carte["id"])
    if state["fortune"] < definition["prixActivation"]:
        _notifier(state, "Activation impossible : "
                         f"{format_euros(definition['prixActivation'])} requis.")
        return state
    state["fortune"] -= definition["prixActivation"]
    carte["utilisee"] = True
    if carte["id"] == "avocat":
        state["avocatArme"] = True
        _notifier(state, "Avocat en alerte : prochaine peine annulée.")
    if carte["id"] == "banquier":
        state["fortune"] += 20000
        state["dette"] += 20000
        _notifier(state, "Emprunt banquier : +20 000 € (remboursés sur les gains).")
    if carte["id"] == "journaliste":
        state["journalisteArme"] = True
        if state["branche"] == "influence":
            state["audience"] = _arrondi(state["audience"] * 1.5)
        _notifier(state, "Journaliste mobilisé : bad buzz couvert, visibilité en hausse.")
    return state


# ---------- Immobilier ----------
def prix_bien(state, bien_id):
    b = next(x for x in DATA["biens"] if x["id"] == bien_id)
    return _arrondi(b["prix"] * state["marcheImmo"])


def acheter_bien(state, bien_id):
    if not DATA["quartiers"][state["quartier"]]["immobilier"]:
        _notifier(state, "Aucun bien à acheter dans un quartier dangereux.")
        return state
    definition = next(x for x in DATA["biens"] if x["id"] == bien_id)
    prix = prix_bien(state, bien_id)
    if state["fortune"] < prix:
        _notifier(state, f"Pas assez d'argent pour {definition['nom']} "
                         f"({format_euros(prix)}).")
        return state
    state["fortune"] -= prix
    state["biens"].append({
        "id": bien_id, "nom": definition["nom"], "prixAchat": prix, "valeur": prix,
        "travauxRestants": 0, "travauxTotal": definition["travauxAnnees"],
        "travauxPrix": definition["travauxPrix"], "loue": False,
    })
    _notifier(state, f"Acheté : {definition['nom']} pour {format_euros(prix)}"
                     + (" (prix de krach !)" if state["krach"] else "") + ".")
    return state


def lancer_travaux(state, index):
    if index < 0 or index >= len(state["biens"]):
        return state
    b = state["biens"][index]
    if b["travauxRestants"] > 0 or b["valeur"] > b["prixAchat"]:
        return state
    if state["fortune"] < b["travauxPrix"]:
        _notifier(state, f"Travaux impossibles : {format_euros(b['travauxPrix'])} requis.")
        return state
    state["fortune"] -= b["travauxPrix"]
    b["travauxRestants"] = b["travauxTotal"]
    b["loue"] = False
    _notifier(state, f"Travaux lancés sur {b['nom']} ({b['travauxTotal']} an(s), "
                     "en parallèle de ta vie).")
    return state


def basculer_location(state, index):
    if index < 0 or index >= len(state["biens"]):
        return state
    b = state["biens"][index]
    if b["travauxRestants"] > 0:
        return state
    b["loue"] = not b["loue"]
    _notifier(state, b["nom"] + (f" mis en location : "
                                 f"+{format_euros(b['valeur'] * DATA['rendementLocatif'])}/an."
                                 if b["loue"] else " retiré de la location."))
    return state


def vendre_bien(state, index):
    if index < 0 or index >= len(state["biens"]):
        return state
    b = state["biens"][index]
    prix = _arrondi(b["valeur"] * state["marcheImmo"])
    state["fortune"] += prix
    del state["biens"][index]
    _notifier(state, f"{b['nom']} vendu : +{format_euros(prix)}.")
    return state
