from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .api import (
    annotations,
    auth,
    catalogue,
    commentaires,
    elements,
    evaluation,
    flux,
    geocode,
    import_elements,
    livraisons,
    perspectives,
    rapport,
    scenarios,
    signalements,
    terrains,
    territoires,
)
from .config import ENVIRONNEMENT
from .db import SessionLocal, engine
from .dependencies import get_current_user
from .migrations import appliquer_migrations
from .seed import seed_initial
from .ports.altimetrie import AltimetrieErreur
from .ports.ressources_erp import ErpIndisponible
from .services.erreurs import ConflitError, IntrouvableError, ValidationMetierError
from .services.limitation import TropDeTentatives


@asynccontextmanager
async def lifespan(app: FastAPI):
    appliquer_migrations(engine)
    with SessionLocal() as session:
        seed_initial(session, ENVIRONNEMENT)
    yield


app = FastAPI(title="PermaDesign Prototype", version="0.2.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(IntrouvableError)
async def introuvable_handler(request: Request, exc: IntrouvableError):
    return JSONResponse(status_code=404, content={"detail": str(exc)})


@app.exception_handler(AltimetrieErreur)
async def altimetrie_handler(request: Request, exc: AltimetrieErreur):
    # Fournisseur externe indisponible / sans donnée : passerelle en erreur.
    return JSONResponse(status_code=502, content={"detail": str(exc)})


@app.exception_handler(ErpIndisponible)
async def erp_handler(request: Request, exc: ErpIndisponible):
    return JSONResponse(status_code=502, content={"detail": str(exc)})


@app.exception_handler(TropDeTentatives)
async def trop_de_tentatives_handler(request: Request, exc: TropDeTentatives):
    return JSONResponse(
        status_code=429,
        content={"detail": str(exc)},
        headers={"Retry-After": str(exc.attente_s)},
    )


@app.exception_handler(ConflitError)
async def conflit_handler(request: Request, exc: ConflitError):
    return JSONResponse(status_code=409, content={"detail": str(exc)})


@app.exception_handler(ValidationMetierError)
async def validation_metier_handler(request: Request, exc: ValidationMetierError):
    return JSONResponse(status_code=422, content={"detail": str(exc)})


# Authentification ouverte (login/register/me) ; tout le reste exige un compte.
app.include_router(auth.router)

# Connexion obligatoire : garde d'authentification globale sur les autres routeurs
# (les gardes fines de permission par scénario s'ajoutent au niveau des routes).
AUTH = [Depends(get_current_user)]
app.include_router(terrains.router, dependencies=AUTH)
app.include_router(territoires.router, dependencies=AUTH)
app.include_router(scenarios.router, dependencies=AUTH)
app.include_router(elements.router, dependencies=AUTH)
app.include_router(catalogue.router, dependencies=AUTH)
app.include_router(flux.router, dependencies=AUTH)
app.include_router(perspectives.router, dependencies=AUTH)
app.include_router(annotations.router, dependencies=AUTH)
app.include_router(commentaires.router, dependencies=AUTH)
app.include_router(signalements.router, dependencies=AUTH)
app.include_router(geocode.router, dependencies=AUTH)
app.include_router(evaluation.router, dependencies=AUTH)
app.include_router(livraisons.router, dependencies=AUTH)
app.include_router(rapport.router, dependencies=AUTH)
app.include_router(import_elements.router, dependencies=AUTH)
# Applications externes : authentifiées par jeton d'intégration (pas de JWT).
app.include_router(import_elements.router_integrations)
