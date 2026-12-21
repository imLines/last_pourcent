"""Équivalence croisée JS -> Python.

Les trajectoires de référence (vecteurs-equivalence.json) ont été
générées par le moteur JS v0.1.0 avant son portage, avec des seeds
fixées et des séquences d'actions scriptées couvrant naissance, les
trois branches, vol/prison, appels finance, études, immobilier et mort.
Le moteur Python doit produire exactement les mêmes états, rngState
compris.
"""

import json
import math
from pathlib import Path

from app.services import game_engine as E

VECTEURS = json.loads(
    (Path(__file__).parent / "vecteurs-equivalence.json").read_text(encoding="utf-8"))

ACTIONS = {
    "choisirBranche": lambda s, a: E.choisir_branche(s, a[0]),
    "commencerAnneeFinance": lambda s, a: E.commencer_annee_finance(s),
    "resoudreAppel": lambda s, a: E.resoudre_appel(s, a[0]),
    "finirAnneeFinance": lambda s, a: E.finir_annee_finance(s),
    "actionVol": lambda s, a: E.action_vol(s),
    "actionPreparation": lambda s, a: E.action_preparation(s),
    "actionVente": lambda s, a: E.action_vente(s, a[0]),
    "actionBraquage": lambda s, a: E.action_braquage(s, a[0], a[1] if len(a) > 1 else None),
    "actionPublier": lambda s, a: E.action_publier(s),
    "actionEtudier": lambda s, a: E.action_etudier(s, a[0]),
    "actionApprendre": lambda s, a: E.action_apprendre(s, a[0]),
    "actionDemenager": lambda s, a: E.action_demenager(s, a[0]),
    "actionSoin": lambda s, a: E.action_soin(s, a[0]),
    "actionRepos": lambda s, a: E.action_repos(s),
    "acheterObjet": lambda s, a: E.acheter_objet(s, a[0]),
    "acheterCarte": lambda s, a: E.acheter_carte(s, a[0]),
    "activerCarte": lambda s, a: E.activer_carte(s, a[0]),
    "acheterBien": lambda s, a: E.acheter_bien(s, a[0]),
    "lancerTravaux": lambda s, a: E.lancer_travaux(s, a[0]),
    "basculerLocation": lambda s, a: E.basculer_location(s, a[0]),
    "vendreBien": lambda s, a: E.vendre_bien(s, a[0]),
}


def _egal(actuel, attendu, chemin=""):
    if isinstance(actuel, bool) or isinstance(attendu, bool):
        assert actuel is attendu, f"{chemin}: {actuel!r} != {attendu!r}"
        return
    if isinstance(actuel, (int, float)) and isinstance(attendu, (int, float)):
        assert math.isclose(actuel, attendu, rel_tol=0, abs_tol=1e-9), \
            f"{chemin}: {actuel!r} != {attendu!r}"
        return
    if isinstance(attendu, dict):
        assert isinstance(actuel, dict), f"{chemin}: {actuel!r} n'est pas un dict"
        for cle in set(actuel) | set(attendu):
            _egal(actuel.get(cle), attendu.get(cle), f"{chemin}.{cle}")
        return
    if isinstance(attendu, list):
        assert len(actuel) == len(attendu), \
            f"{chemin}: longueurs {len(actuel)} != {len(attendu)}"
        for i, (x, y) in enumerate(zip(actuel, attendu)):
            _egal(x, y, f"{chemin}[{i}]")
        return
    assert actuel == attendu, f"{chemin}: {actuel!r} != {attendu!r}"


def _snapshot(etat, attendu):
    actuel = {k: etat.get(k) for k in attendu
              if k not in ("journal_taille", "historique_taille")}
    actuel["journal_taille"] = len(etat["journal"])
    actuel["historique_taille"] = len(etat["historique"])
    return actuel


def test_trajectoires_identiques_au_moteur_js():
    assert len(VECTEURS["scenarios"]) == 5
    for scenario in VECTEURS["scenarios"]:
        etat = E.nouvelle_vie(scenario["seed"], scenario["options"])
        _egal(_snapshot(etat, scenario["etapes"][0]),
              scenario["etapes"][0], scenario["nom"] + " naissance")
        for i, (fn, *args) in enumerate(scenario["actions"]):
            ACTIONS[fn](etat, args)
            attendu = scenario["etapes"][i + 1]
            _egal(_snapshot(etat, attendu), attendu,
                  f"{scenario['nom']} étape {i + 1} ({fn})")
