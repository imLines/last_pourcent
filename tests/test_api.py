"""Tests API FastAPI : création, actions, idempotence, 409, persistance."""

import pytest
from fastapi.testclient import TestClient

from app.main import creer_app
from app.services.store import Store


@pytest.fixture()
def client(tmp_path):
    store = Store(tmp_path / "test.sqlite3")
    with TestClient(creer_app(store)) as c:
        yield c
    store.fermer()


def _creer_vie(client, mode="entrainement"):
    reponse = client.post("/api/vies", json={"mode": mode})
    assert reponse.status_code == 201, reponse.text
    return reponse.json()


def _branche_possible(vie):
    return "rue" if vie["envNiveau"] == 1 else "finance"


def test_creation_sans_seed_exposee(client):
    corps = _creer_vie(client, "classee")
    vie = corps["vie"]
    assert vie["phase"] == "naissance"
    assert vie["mode"] == "classee"
    assert "seed" not in vie
    assert "rngState" not in vie
    assert "seed" not in str(corps)
    assert "rngState" not in str(corps)


def test_mode_invalide_refuse(client):
    assert client.post("/api/vies", json={"mode": "triche"}).status_code == 422


def test_branche_puis_action_un_an(client):
    vie = _creer_vie(client)["vie"]
    branche = _branche_possible(vie)
    reponse = client.post(f"/api/vies/{vie['id']}/branche",
                          json={"branche": branche})
    assert reponse.status_code == 200, reponse.text
    vie = reponse.json()["vie"]
    assert vie["branche"] == branche
    age = vie["age"]
    reponse = client.post(f"/api/vies/{vie['id']}/actions", json={
        "action": "repos", "params": {}, "client_action_id": "a1"})
    assert reponse.status_code == 200, reponse.text
    assert reponse.json()["vie"]["age"] == age + 1


def test_idempotence_rejeu_ne_consomme_pas_deux_ans(client):
    vie = _creer_vie(client)["vie"]
    client.post(f"/api/vies/{vie['id']}/branche",
                json={"branche": _branche_possible(vie)})
    corps = {"action": "repos", "params": {}, "client_action_id": "meme-id"}
    premiere = client.post(f"/api/vies/{vie['id']}/actions", json=corps).json()
    rejeu = client.post(f"/api/vies/{vie['id']}/actions", json=corps).json()
    assert rejeu["idempotent"] is True
    assert rejeu["vie"]["age"] == premiere["vie"]["age"]
    assert rejeu["vie"]["fortune"] == premiere["vie"]["fortune"]
    # Même id, autre action : conflit.
    autre = client.post(f"/api/vies/{vie['id']}/actions", json={
        "action": "vol", "params": {}, "client_action_id": "meme-id"})
    assert autre.status_code == 409


def test_409_action_incoherente(client):
    vie = _creer_vie(client)["vie"]
    # Action avant le choix de branche.
    reponse = client.post(f"/api/vies/{vie['id']}/actions", json={
        "action": "repos", "params": {}, "client_action_id": "x1"})
    assert reponse.status_code == 409
    client.post(f"/api/vies/{vie['id']}/branche",
                json={"branche": _branche_possible(vie)})
    # Double choix de branche.
    reponse = client.post(f"/api/vies/{vie['id']}/branche",
                          json={"branche": "rue"})
    assert reponse.status_code == 409
    # Action inconnue et action d'une autre branche.
    for i, action in enumerate(["danser", "publier"]):
        reponse = client.post(f"/api/vies/{vie['id']}/actions", json={
            "action": action, "params": {}, "client_action_id": f"x{i + 2}"})
        assert reponse.status_code == 409, action


def test_histogramme_rue(client):
    vie = _creer_vie(client)["vie"]
    client.post(f"/api/vies/{vie['id']}/branche", json={"branche": "rue"})
    reponse = client.get(f"/api/vies/{vie['id']}/histogramme",
                         params={"action": "vol"})
    assert reponse.status_code == 200
    issues = reponse.json()["issues"]
    assert abs(sum(i["proba"] for i in issues) - 100) < 1e-9
    assert issues[0]["type"] == "prison"


def test_finance_appels_sans_qualite_cachee(client):
    # Chercher une naissance non dangereuse pour pouvoir choisir finance.
    for _ in range(30):
        vie = _creer_vie(client)["vie"]
        if vie["envNiveau"] > 1:
            break
    else:
        pytest.skip("aucune naissance finance en 30 tirages")
    client.post(f"/api/vies/{vie['id']}/branche", json={"branche": "finance"})
    reponse = client.post(f"/api/vies/{vie['id']}/actions", json={
        "action": "commencer-annee", "params": {}, "client_action_id": "f1"})
    assert reponse.status_code == 200, reponse.text
    appel = reponse.json()["vie"]["appelEnCours"]
    assert appel is not None
    assert "qualite" not in appel  # cachée tant que non vérifiée
    reponse = client.post(f"/api/vies/{vie['id']}/actions", json={
        "action": "verifier", "params": {}, "client_action_id": "f2"})
    assert reponse.json()["vie"]["appelEnCours"]["qualite"] in (
        "sain", "neutre", "toxique")


def test_abandon_puis_action_refusee(client):
    vie = _creer_vie(client)["vie"]
    client.post(f"/api/vies/{vie['id']}/branche",
                json={"branche": _branche_possible(vie)})
    reponse = client.post(f"/api/vies/{vie['id']}/abandon")
    assert reponse.status_code == 200
    assert reponse.json()["vie"]["mort"] is True
    assert reponse.json()["vie"]["causeMort"] == "Abandon"
    reponse = client.post(f"/api/vies/{vie['id']}/actions", json={
        "action": "repos", "params": {}, "client_action_id": "apres-abandon"})
    assert reponse.status_code == 409


def test_reprise_apres_redemarrage(tmp_path):
    chemin = tmp_path / "persist.sqlite3"
    store = Store(chemin)
    with TestClient(creer_app(store)) as c:
        vie = _creer_vie(c)["vie"]
        c.post(f"/api/vies/{vie['id']}/branche",
               json={"branche": _branche_possible(vie)})
        age = c.post(f"/api/vies/{vie['id']}/actions", json={
            "action": "repos", "params": {},
            "client_action_id": "avant-restart"}).json()["vie"]["age"]
    store.fermer()
    # Nouveau processus simulé : nouveau Store sur le même fichier.
    store2 = Store(chemin)
    with TestClient(creer_app(store2)) as c:
        reponse = c.get(f"/api/vies/{vie['id']}")
        assert reponse.status_code == 200
        assert reponse.json()["vie"]["age"] == age
        # L'idempotence survit aussi au redémarrage.
        rejeu = c.post(f"/api/vies/{vie['id']}/actions", json={
            "action": "repos", "params": {},
            "client_action_id": "avant-restart"}).json()
        assert rejeu["idempotent"] is True
        assert rejeu["vie"]["age"] == age
    store2.fermer()


def test_vie_introuvable_404(client):
    assert client.get("/api/vies/inexistante").status_code == 404
