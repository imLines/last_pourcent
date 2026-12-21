"""store.py — Persistance des vies en SQLite local.

Une vie = un état moteur complet (seed comprise, côté serveur uniquement)
sérialisé en JSON. Les actions idempotentes sont journalisées par
(vie, client_action_id) avec leur réponse, pour qu'un renvoi réseau ne
consomme jamais deux années.

Chemin configurable par la variable d'environnement LAST_POURCENT_DB ;
par défaut data/last_pourcent.sqlite3 à la racine du dépôt (ignoré par
git). Structure prête pour PostgreSQL plus tard : tout passe par cette
classe, l'API ne connaît pas SQL.
"""

import json
import os
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path

RACINE = Path(__file__).resolve().parents[2]


def chemin_db_par_defaut() -> Path:
    env = os.environ.get("LAST_POURCENT_DB")
    if env:
        return Path(env)
    return RACINE / "data" / "last_pourcent.sqlite3"


class Store:
    def __init__(self, chemin: Path | str | None = None):
        self.chemin = Path(chemin) if chemin else chemin_db_par_defaut()
        self.chemin.parent.mkdir(parents=True, exist_ok=True)
        self._verrou = threading.Lock()
        self._conn = sqlite3.connect(self.chemin, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        with self._verrou:
            self._conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS vies (
                    id TEXT PRIMARY KEY,
                    mode TEXT NOT NULL,
                    etat_json TEXT NOT NULL,
                    cree_le TEXT NOT NULL,
                    maj_le TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS actions (
                    vie_id TEXT NOT NULL,
                    client_action_id TEXT NOT NULL,
                    requete_json TEXT NOT NULL,
                    reponse_json TEXT NOT NULL,
                    PRIMARY KEY (vie_id, client_action_id)
                );
                """
            )
            self._conn.commit()

    @staticmethod
    def _maintenant() -> str:
        return datetime.now(timezone.utc).isoformat()

    def creer_vie(self, mode: str, etat: dict) -> str:
        vie_id = uuid.uuid4().hex
        maintenant = self._maintenant()
        with self._verrou:
            self._conn.execute(
                "INSERT INTO vies (id, mode, etat_json, cree_le, maj_le) VALUES (?, ?, ?, ?, ?)",
                (vie_id, mode, json.dumps(etat), maintenant, maintenant),
            )
            self._conn.commit()
        return vie_id

    def lire_vie(self, vie_id: str) -> dict | None:
        with self._verrou:
            ligne = self._conn.execute(
                "SELECT id, mode, etat_json FROM vies WHERE id = ?", (vie_id,)
            ).fetchone()
        if ligne is None:
            return None
        return {"id": ligne["id"], "mode": ligne["mode"],
                "etat": json.loads(ligne["etat_json"])}

    def sauver_vie(self, vie_id: str, etat: dict) -> None:
        with self._verrou:
            self._conn.execute(
                "UPDATE vies SET etat_json = ?, maj_le = ? WHERE id = ?",
                (json.dumps(etat), self._maintenant(), vie_id),
            )
            self._conn.commit()

    def lire_action(self, vie_id: str, client_action_id: str) -> dict | None:
        with self._verrou:
            ligne = self._conn.execute(
                "SELECT requete_json, reponse_json FROM actions "
                "WHERE vie_id = ? AND client_action_id = ?",
                (vie_id, client_action_id),
            ).fetchone()
        if ligne is None:
            return None
        return {"requete": json.loads(ligne["requete_json"]),
                "reponse": json.loads(ligne["reponse_json"])}

    def sauver_action(self, vie_id: str, client_action_id: str,
                      requete: dict, reponse: dict) -> None:
        with self._verrou:
            self._conn.execute(
                "INSERT OR REPLACE INTO actions "
                "(vie_id, client_action_id, requete_json, reponse_json) VALUES (?, ?, ?, ?)",
                (vie_id, client_action_id, json.dumps(requete), json.dumps(reponse)),
            )
            self._conn.commit()

    def fermer(self) -> None:
        with self._verrou:
            self._conn.close()
