"""api.py — Endpoints du jeu. Le serveur est l'autorité.

Le client envoie des intentions d'action, jamais un état modifié. Chaque
réponse renvoie la vie complète (vue filtrée : seed et rngState ne
sortent jamais, qualité d'un client finance cachée tant qu'elle n'est
pas vérifiée) plus les événements à afficher.

Garde-fous : validation de phase/branche/paramètres côté serveur (409 si
l'état est incohérent avec l'action demandée), idempotence par
client_action_id (un renvoi réseau rejoue la même réponse, sans
consommer une deuxième année).
"""

import copy
import secrets

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from .services import game_engine as E
from .services.game_data import GAME_DATA as D

router = APIRouter(prefix="/api")

VERSION = "0.2.0"
MODES = ("entrainement", "classee")
BRANCHES = ("finance", "rue", "influence")


class CreationVie(BaseModel):
    mode: str = "entrainement"


class ChoixBranche(BaseModel):
    branche: str


class Action(BaseModel):
    action: str
    params: dict = Field(default_factory=dict)
    client_action_id: str


def _store(request: Request):
    return request.app.state.store


def vue_publique(vie_id: str, mode: str, etat: dict) -> dict:
    """Vue filtrée + champs calculés pour l'UI mince. Jamais seed/rngState."""
    vue = copy.deepcopy(etat)
    vue.pop("seed", None)
    vue.pop("rngState", None)
    if vue.get("appelEnCours") and not vue["appelEnCours"].get("revele"):
        vue["appelEnCours"].pop("qualite", None)
    for client in vue.get("clients", []):
        client.pop("toxique", None)
    vue["id"] = vie_id
    vue["mode"] = mode
    vue["top"] = E.top_pour_fortune(etat["fortune"])
    vue["salaireAnnuel"] = E.salaire_annuel(etat) if etat["branche"] == "finance" else None
    vue["prixBiens"] = {b["id"]: E.prix_bien(etat, b["id"]) for b in D["biens"]}
    vue["risqueVolActuel"] = E.histogramme_vol(etat)[0]["proba"]
    return vue


def _reponse(vie_id: str, mode: str, etat: dict) -> dict:
    evenements = []
    if etat.get("notification"):
        evenements.append({"type": "notification", "texte": etat["notification"]})
    if etat.get("coupDur"):
        evenements.append({"type": "coupDur", "titre": etat["coupDur"]["titre"],
                           "texte": etat["coupDur"]["texte"]})
    return {"vie": vue_publique(vie_id, mode, etat), "evenements": evenements}


def _lire_ou_404(request: Request, vie_id: str) -> dict:
    vie = _store(request).lire_vie(vie_id)
    if vie is None:
        raise HTTPException(status_code=404, detail="Vie introuvable.")
    return vie


def _conflit(detail: str):
    raise HTTPException(status_code=409, detail=detail)


@router.get("/sante")
def sante():
    return {"statut": "ok", "version": VERSION}


@router.get("/donnees")
def donnees():
    """Données d'affichage (branches, quartiers, prix de base...) pour l'UI."""
    return D


@router.post("/vies", status_code=201)
def creer_vie(corps: CreationVie, request: Request):
    if corps.mode not in MODES:
        raise HTTPException(status_code=422,
                            detail=f"mode doit être l'un de {MODES}.")
    etat = E.nouvelle_vie(secrets.randbits(32))
    vie_id = _store(request).creer_vie(corps.mode, etat)
    return _reponse(vie_id, corps.mode, etat)


@router.get("/vies/{vie_id}")
def lire_vie(vie_id: str, request: Request):
    vie = _lire_ou_404(request, vie_id)
    return _reponse(vie_id, vie["mode"], vie["etat"])


@router.post("/vies/{vie_id}/branche")
def choisir_branche(vie_id: str, corps: ChoixBranche, request: Request):
    vie = _lire_ou_404(request, vie_id)
    etat = vie["etat"]
    if corps.branche not in BRANCHES:
        raise HTTPException(status_code=422,
                            detail=f"branche doit être l'une de {BRANCHES}.")
    if etat["phase"] != "naissance" or etat["branche"]:
        _conflit("La branche a déjà été choisie pour cette vie.")
    env = D["environnements"][etat["envNiveau"] - 1]
    if env["rueForcee"] and corps.branche != "rue":
        _conflit("Quartier dangereux : la rue s'impose.")
    etat["notification"] = None
    etat["coupDur"] = None
    E.choisir_branche(etat, corps.branche)
    _store(request).sauver_vie(vie_id, etat)
    return _reponse(vie_id, vie["mode"], etat)


@router.get("/vies/{vie_id}/histogramme")
def histogramme(vie_id: str, request: Request, action: str,
                mode: str | None = None, cible: str | None = None):
    vie = _lire_ou_404(request, vie_id)
    etat = vie["etat"]
    if etat["phase"] != "jeu" or etat["mort"]:
        _conflit("Cette vie n'est pas en cours de jeu.")
    if etat["branche"] != "rue":
        _conflit("Les histogrammes de pari concernent la branche rue.")
    if action == "vol":
        issues = E.histogramme_vol(etat)
    elif action == "vente":
        if mode not in [m["id"] for m in D["modesVente"]]:
            raise HTTPException(status_code=422, detail="mode de vente inconnu.")
        issues = E.histogramme_vente(etat, mode)
    elif action == "braquage":
        if cible not in [c["id"] for c in D["ciblesBraquage"]]:
            raise HTTPException(status_code=422, detail="cible de braquage inconnue.")
        issues = E.histogramme_braquage(etat, cible)
    else:
        raise HTTPException(status_code=422,
                            detail="action doit être vol, vente ou braquage.")
    return {"action": action, "issues": issues}


def _entier(params: dict, nom: str) -> int:
    valeur = params.get(nom)
    if not isinstance(valeur, int) or isinstance(valeur, bool):
        _conflit(f"Paramètre {nom} : entier attendu.")
    return valeur


def _appliquer_action(etat: dict, action: str, params: dict) -> None:
    """Valide puis applique. Lève 409 si incohérent avec l'état."""
    if etat["phase"] != "jeu" or etat["mort"]:
        _conflit("Cette vie n'est pas en cours de jeu.")
    branche = etat["branche"]

    def exiger_branche(*branches):
        if branche not in branches:
            _conflit(f"Action {action} impossible dans la branche {branche}.")

    if action == "commencer-annee":
        exiger_branche("finance")
        if etat["financeEnCours"] or etat["appelEnCours"]:
            _conflit("L'année finance est déjà commencée.")
        E.commencer_annee_finance(etat)
    elif action in ("vendre", "verifier", "flair", "passer"):
        exiger_branche("finance")
        if not etat["appelEnCours"]:
            _conflit("Aucun appel client en cours.")
        if action == "vendre":
            produit = _entier(params, "produit")
            if produit not in (0, 1):
                _conflit("produit doit être 0 ou 1.")
            E.resoudre_appel(etat, {"type": "vendre", "produit": produit})
        else:
            E.resoudre_appel(etat, {"type": action})
    elif action == "finir-annee":
        exiger_branche("finance")
        if not etat["financeEnCours"] or etat["appelEnCours"]:
            _conflit("Aucune année finance à finir (appels restants ou non commencée).")
        E.finir_annee_finance(etat)
    elif action == "vol":
        exiger_branche("rue")
        E.action_vol(etat)
    elif action == "preparation":
        exiger_branche("rue")
        E.action_preparation(etat)
    elif action == "vente":
        exiger_branche("rue")
        if etat["rang"] < 1:
            _conflit("La vente demande le rang Dealer ou plus.")
        if params.get("mode") not in [m["id"] for m in D["modesVente"]]:
            _conflit("mode de vente inconnu.")
        E.action_vente(etat, params["mode"])
    elif action == "braquage":
        exiger_branche("rue")
        if etat["rang"] < 2:
            _conflit("Le braquage demande le rang Chef de bande ou plus.")
        if params.get("cible") not in [c["id"] for c in D["ciblesBraquage"]]:
            _conflit("cible de braquage inconnue.")
        choix = params.get("choix_arrestation", "assumer")
        if choix not in ("assumer", "donner"):
            _conflit("choix_arrestation doit être assumer ou donner.")
        E.action_braquage(etat, params["cible"], choix)
    elif action == "publier":
        exiger_branche("influence")
        E.action_publier(etat)
    elif action == "repos":
        E.action_repos(etat)
    elif action == "etudier":
        if params.get("etude") not in [e["id"] for e in D["etudes"]]:
            _conflit("étude inconnue.")
        if etat["etudes"].get(params["etude"]):
            _conflit("Diplôme déjà obtenu.")
        E.action_etudier(etat, params["etude"])
    elif action in ("apprendre-video", "apprendre-livre"):
        type_ = "video" if action == "apprendre-video" else "livre"
        prix = 200 if type_ == "video" else 600
        if etat["fortune"] < prix:
            _conflit(f"Pas assez d'argent ({prix} € requis).")
        E.action_apprendre(etat, type_)
    elif action == "demenager":
        quartier = _entier(params, "quartier")
        if not 0 <= quartier < len(D["quartiers"]):
            _conflit("quartier inconnu.")
        if quartier == etat["quartier"]:
            _conflit("Déjà dans ce quartier.")
        if etat["fortune"] < D["quartiers"][quartier]["prix"]:
            _conflit("Pas assez d'argent pour déménager là.")
        E.action_demenager(etat, quartier)
    elif action == "soin":
        soin = next((s for s in D["soins"] if s["id"] == params.get("soin")), None)
        if soin is None:
            _conflit("soin inconnu.")
        if etat["fortune"] < soin["prix"]:
            _conflit("Pas assez d'argent pour ce soin.")
        E.action_soin(etat, soin["id"])
    elif action == "objet":
        objet = next((o for o in D["boutique"] if o["id"] == params.get("objet")), None)
        if objet is None:
            _conflit("objet inconnu.")
        if objet["id"] in etat["objets"]:
            _conflit("Objet déjà possédé.")
        if etat["fortune"] < objet["prix"]:
            _conflit("Pas assez d'argent pour cet objet.")
        E.acheter_objet(etat, objet["id"])
    elif action == "acheter-carte":
        if params.get("carte") not in [c["id"] for c in D["cartes"]]:
            _conflit("carte inconnue.")
        if etat["fortune"] < 4000:
            _conflit("Pas assez d'argent pour recruter (4 000 €).")
        E.acheter_carte(etat, params["carte"])
    elif action == "carte":
        index = _entier(params, "index")
        if not 0 <= index < len(etat["cartes"]):
            _conflit("carte introuvable.")
        carte = etat["cartes"][index]
        if carte["utilisee"]:
            _conflit("Carte déjà utilisée.")
        definition = next(c for c in D["cartes"] if c["id"] == carte["id"])
        if etat["fortune"] < definition["prixActivation"]:
            _conflit("Pas assez d'argent pour activer cette carte.")
        E.activer_carte(etat, index)
    elif action == "acheter-bien":
        bien = next((b for b in D["biens"] if b["id"] == params.get("bien")), None)
        if bien is None:
            _conflit("bien inconnu.")
        if not D["quartiers"][etat["quartier"]]["immobilier"]:
            _conflit("Aucun bien à acheter dans un quartier dangereux.")
        if etat["fortune"] < E.prix_bien(etat, bien["id"]):
            _conflit("Pas assez d'argent pour ce bien.")
        E.acheter_bien(etat, bien["id"])
    elif action in ("bien-travaux", "bien-location", "bien-vendre"):
        index = _entier(params, "index")
        if not 0 <= index < len(etat["biens"]):
            _conflit("bien introuvable.")
        if action == "bien-travaux":
            b = etat["biens"][index]
            if b["travauxRestants"] > 0 or b["valeur"] > b["prixAchat"]:
                _conflit("Travaux impossibles sur ce bien.")
            if etat["fortune"] < b["travauxPrix"]:
                _conflit("Pas assez d'argent pour les travaux.")
            E.lancer_travaux(etat, index)
        elif action == "bien-location":
            if etat["biens"][index]["travauxRestants"] > 0:
                _conflit("Bien en travaux, location impossible.")
            E.basculer_location(etat, index)
        else:
            E.vendre_bien(etat, index)
    else:
        _conflit(f"Action inconnue : {action}.")


@router.post("/vies/{vie_id}/actions")
def agir(vie_id: str, corps: Action, request: Request):
    store = _store(request)
    vie = _lire_ou_404(request, vie_id)
    if not corps.client_action_id:
        raise HTTPException(status_code=422, detail="client_action_id requis.")
    requete = {"action": corps.action, "params": corps.params}
    deja = store.lire_action(vie_id, corps.client_action_id)
    if deja is not None:
        if deja["requete"] != requete:
            _conflit("client_action_id déjà utilisé pour une autre action.")
        reponse = copy.deepcopy(deja["reponse"])
        reponse["idempotent"] = True
        return reponse
    etat = vie["etat"]
    etat["notification"] = None
    etat["coupDur"] = None
    _appliquer_action(etat, corps.action, corps.params)
    reponse = _reponse(vie_id, vie["mode"], etat)
    store.sauver_vie(vie_id, etat)
    store.sauver_action(vie_id, corps.client_action_id, requete, reponse)
    return reponse


@router.post("/vies/{vie_id}/abandon")
def abandonner(vie_id: str, request: Request):
    vie = _lire_ou_404(request, vie_id)
    etat = vie["etat"]
    if not etat["mort"]:
        etat["mort"] = True
        etat["phase"] = "fin"
        etat["causeMort"] = "Abandon"
        etat["notification"] = None
        etat["coupDur"] = None
        etat["journal"].insert(0, {"age": etat["age"],
                                   "texte": "Vie abandonnée volontairement."})
        _store(request).sauver_vie(vie_id, etat)
    return _reponse(vie_id, vie["mode"], etat)
