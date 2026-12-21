"""Simulation de milliers de vies par stratégie.

Usage : python tools/simulate.py [nbVies]
Vérifie : pas de NaN, pas de fortune négative incontrôlée, pas de boucle
infinie. Bots identiques à la simulation JS v0.1.0, mêmes seeds : les
médianes doivent être identiques (moteur porté à l'équivalence prouvée).
"""

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.services import game_engine as E  # noqa: E402


def soins_si_besoin(s):
    if s["sante"] <= 3 and s["fortune"] > 5000:
        E.action_soin(s, "hopital")
        return True
    if s["sante"] <= 5 and s["fortune"] > 1000:
        E.action_soin(s, "medicaments")
    return False


def immobilier_si_riche(s):
    if s["fortune"] > 220000 and len(s["biens"]) < 3 and s["quartier"] > 0:
        E.acheter_bien(s, "maison" if s["fortune"] > 1200000 else "appartement")
        if s["biens"]:
            E.lancer_travaux(s, len(s["biens"]) - 1)
    for i, b in enumerate(s["biens"]):
        if not b["loue"] and b["travauxRestants"] == 0:
            E.basculer_location(s, i)


def strategie_finance(s):
    E.choisir_branche(s, "rue" if s["envNiveau"] == 1 else "finance")
    while not s["mort"] and s["age"] < 110:
        if soins_si_besoin(s):
            continue
        immobilier_si_riche(s)
        if s["branche"] == "rue":
            if s["fortune"] > 4000 and s["quartier"] == 0:
                E.action_demenager(s, 2)
                continue
            E.action_vol(s)
            continue
        E.commencer_annee_finance(s)
        while s["appelEnCours"]:
            E.resoudre_appel(s, {"type": "verifier"})
            if s["appelEnCours"]["qualite"] == "toxique":
                E.resoudre_appel(s, {"type": "passer"})
            else:
                E.resoudre_appel(s, {"type": "vendre", "produit": 0})
        E.finir_annee_finance(s)
    return s


def strategie_rue(s):
    E.choisir_branche(s, "rue")
    while not s["mort"] and s["age"] < 110:
        if soins_si_besoin(s):
            continue
        immobilier_si_riche(s)
        if s["rang"] == 0:
            E.action_vol(s)
        elif s["rang"] == 1:
            E.action_vente(s, "afond")
        elif s["age"] % 2 == 0:
            E.action_braquage(s, "bijouterie", "assumer")
        else:
            E.action_vente(s, "afond")
    return s


def strategie_influence(s):
    E.choisir_branche(s, "rue" if s["envNiveau"] == 1 else "influence")
    etudie = False
    while not s["mort"] and s["age"] < 110:
        if soins_si_besoin(s):
            continue
        immobilier_si_riche(s)
        if s["branche"] == "rue":
            if s["fortune"] > 4000 and s["quartier"] == 0:
                E.action_demenager(s, 2)
                continue
            E.action_vol(s)
            continue
        if not etudie and not s["etudes"].get("communication"):
            E.action_etudier(s, "communication")
            if s["etudes"].get("communication"):
                etudie = True
            continue
        E.action_publier(s)
    return s


STRATEGIES = {
    "Finance prudente": strategie_finance,
    "Rue risquée": strategie_rue,
    "Influence": strategie_influence,
}


def _mediane(valeurs):
    triees = sorted(valeurs)
    return triees[len(triees) // 2]


def _percentile(valeurs, p):
    triees = sorted(valeurs)
    return triees[min(len(triees) - 1, math.floor(len(triees) * p))]


def _fmt(v):
    return f"{v:.1f}".replace(".", ",")


def main():
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 3000
    echecs = 0
    for nom, strategie in STRATEGIES.items():
        fortunes, ages, tops = [], [], []
        nan = tres_negatif = non_mort = prison_total = top10 = rang_max = 0
        for i in range(n):
            s = strategie(E.nouvelle_vie(500000 + i * 104729))
            if not (math.isfinite(s["fortune"]) and math.isfinite(s["age"])):
                nan += 1
            if s["fortune"] < -200000:
                tres_negatif += 1
            if not s["mort"]:
                non_mort += 1
            prison_total += s["anneesPrison"]
            rang_max = max(rang_max, s["rang"])
            top = E.top_pour_fortune(s["fortune"])
            if top < 10:
                top10 += 1
            fortunes.append(s["fortune"])
            ages.append(s["age"])
            tops.append(top)
        print(f"\n{nom} — {n} vies")
        print(f"  Fortune médiane {E.format_euros(_mediane(fortunes))}"
              f" · p10 {E.format_euros(_percentile(fortunes, 0.1))}"
              f" · p90 {E.format_euros(_percentile(fortunes, 0.9))}")
        print(f"  Âge de mort médian {_mediane(ages)} ans · Top médian "
              f"{_fmt(_mediane(tops))} % · Top < 10 % : {_fmt(top10 / n * 100)} % des vies")
        print(f"  Prison moyenne {_fmt(prison_total / n)} an(s)/vie · rang max atteint {rang_max}")
        print(f"  NaN={nan} · fortune < −200 k€={tres_negatif} · vies non terminées={non_mort}")
        if nan > 0 or tres_negatif > 0:
            echecs += 1
    print("\nSimulation saine : aucun NaN, aucune fortune incontrôlée."
          if echecs == 0 else "\nPROBLÈMES DÉTECTÉS")
    return 1 if echecs else 0


if __name__ == "__main__":
    raise SystemExit(main())
