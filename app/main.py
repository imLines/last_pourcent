"""main.py — Application FastAPI last_pourcent.

Lancement (bare metal, pas de Docker en dev) :
  Windows PowerShell : .venv\\Scripts\\uvicorn app.main:app --reload
  Linux              : .venv/bin/uvicorn app.main:app --reload
Puis ouvrir http://localhost:8000/

Sert l'API sous /api et l'interface statique (public/) à la racine.
Persistance SQLite locale (voir app/services/store.py, variable
d'environnement LAST_POURCENT_DB).
"""

from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from .api import VERSION, router
from .services.store import Store

RACINE = Path(__file__).resolve().parents[1]
PUBLIC = RACINE / "public"


def creer_app(store: Store | None = None) -> FastAPI:
    app = FastAPI(title="last_pourcent — 1%", version=VERSION)
    app.state.store = store or Store()
    app.include_router(router)
    app.mount("/", StaticFiles(directory=PUBLIC, html=True), name="public")
    return app


app = creer_app()
