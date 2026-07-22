from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .api import (
    annotations,
    catalogue,
    elements,
    evaluation,
    export,
    flux,
    geocode,
    import_elements,
    perspectives,
    rapport,
    scenarios,
    signalements,
    terrains,
)
from .db import SessionLocal, engine
from .models import Base
from .seed import seed_si_vide
from .services.erreurs import IntrouvableError, ValidationMetierError
from .services.snapshots import initialiser_depot


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    initialiser_depot()
    with SessionLocal() as session:
        seed_si_vide(session)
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


@app.exception_handler(ValidationMetierError)
async def validation_metier_handler(request: Request, exc: ValidationMetierError):
    return JSONResponse(status_code=422, content={"detail": str(exc)})


app.include_router(terrains.router)
app.include_router(scenarios.router)
app.include_router(elements.router)
app.include_router(catalogue.router)
app.include_router(flux.router)
app.include_router(perspectives.router)
app.include_router(annotations.router)
app.include_router(signalements.router)
app.include_router(geocode.router)
app.include_router(evaluation.router)
app.include_router(export.router)
app.include_router(rapport.router)
app.include_router(import_elements.router)
