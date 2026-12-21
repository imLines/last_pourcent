"""Règles du moteur Python (miroir des 14 tests JS d'origine)."""

import json

from app.services import game_engine as E


def test_naissance_ponderee_inde_france():
    comptes = {}
    n = 40000
    for i in range(n):
        vie = E.nouvelle_vie(1000003 + i * 7919)
        comptes[vie["pays"]] = comptes.get(vie["pays"], 0) + 1
    part_inde = comptes.get("Inde", 0) / n * 100
    part_france = comptes.get("France", 0) / n * 100
    assert 15.5 < part_inde < 18.5, part_inde
    assert 0.2 < part_france < 0.9, part_france


def test_age_sante_selon_traits():
    vie = E.nouvelle_vie(1, {"savoir": 1, "santeTrait": 4, "envNiveau": 3})
    assert vie["age"] == 20
    assert vie["sante"] == 10
    vie = E.nouvelle_vie(1, {"savoir": 4, "santeTrait": 1, "envNiveau": 3})
    assert vie["age"] == 16
    assert vie["sante"] == 7


def test_environnement_dangereux_rue_forcee():
    vie = E.nouvelle_vie(2, {"envNiveau": 1})
    E.choisir_branche(vie, "finance")
    assert vie["branche"] == "rue"


def test_ancres_top_exactes():
    assert E.top_pour_fortune(0) == 76
    assert E.top_pour_fortune(13500) == 23
    assert E.top_pour_fortune(112000) == 9.5
    assert E.top_pour_fortune(19800000) == 2.2


def test_top_monotone_decroissant():
    fortunes = [-50000, 0, 1000, 10000, 50000, 200000, 1000000, 10000000, 100000000]
    tops = [E.top_pour_fortune(f) for f in fortunes]
    assert tops == sorted(tops, reverse=True)


def test_une_action_un_an():
    vie = E.nouvelle_vie(3, {"envNiveau": 3})
    E.choisir_branche(vie, "influence")
    age = vie["age"]
    E.action_publier(vie)
    assert vie["age"] == age + 1


def test_promotion_aux_conditions():
    vie = E.nouvelle_vie(4, {"envNiveau": 3})
    E.choisir_branche(vie, "rue")
    vie["anciennete"] = 1
    vie["jauge"] = 50
    E.action_repos(vie)  # ancienneté 2, jauge >= 40 -> Dealer
    assert vie["rang"] == 1


def test_pas_de_promotion_sans_jauge():
    vie = E.nouvelle_vie(4, {"envNiveau": 3})
    E.choisir_branche(vie, "rue")
    vie["anciennete"] = 5
    vie["jauge"] = 10
    E.action_repos(vie)
    assert vie["rang"] == 0


def test_histogrammes_somment_a_100():
    vie = E.nouvelle_vie(5, {"envNiveau": 3})
    E.choisir_branche(vie, "rue")
    vie["rang"] = 2
    for issues in (E.histogramme_vol(vie), E.histogramme_vente(vie, "afond"),
                   E.histogramme_braquage(vie, "bijouterie")):
        assert abs(sum(i["proba"] for i in issues) - 100) < 1e-9


def test_prison_sante_et_temps():
    # Recherche d'un vol qui finit en prison, comme le test JS d'origine.
    for seed in range(200):
        vie = E.nouvelle_vie(seed, {"envNiveau": 3})
        E.choisir_branche(vie, "rue")
        age, sante = vie["age"], vie["sante"]
        E.action_vol(vie)
        if vie["anneesPrison"] > 0:
            assert vie["age"] >= age + 1
            assert vie["sante"] <= sante  # santé -1, sauf événements favorables
            return
    raise AssertionError("aucune prison trouvée sur 200 seeds")


def test_mort_sante_zero():
    vie = E.nouvelle_vie(6, {"envNiveau": 3, "santeTrait": 1})
    E.choisir_branche(vie, "finance")
    vie["sante"] = 1
    vie["prochainDeclinAge"] = vie["age"] + 1
    for _ in range(10):
        if vie["mort"]:
            break
        E.action_repos(vie)
    assert vie["mort"] is True
    assert vie["phase"] == "fin"


def test_serialisation_aller_retour_rng_identique():
    vie = E.nouvelle_vie(42, {"envNiveau": 3})
    E.choisir_branche(vie, "rue")
    E.action_vol(vie)
    copie = json.loads(json.dumps(vie))
    E.action_vol(vie)
    E.action_vol(copie)
    assert vie == copie
