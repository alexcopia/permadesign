import os

# Jamais d'appel réseau au fournisseur d'altimétrie IGN ni à PermaGuild ou à l'ERP dans les tests.
os.environ["PERMADESIGN_ALTIMETRIE"] = "mock"
os.environ.pop("PERMADESIGN_PERMAGUILD_URL", None)
os.environ.pop("PERMADESIGN_ERP_URL", None)

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.models import Base
from app.seed import seed_catalogue


@pytest.fixture(autouse=True)
def erp_neuf():
    """Mock ERP (état en mémoire, mis en cache) remis à neuf à chaque test."""
    from app.dependencies import get_livraison_erp_port

    get_livraison_erp_port.cache_clear()


@pytest.fixture(autouse=True)
def limiteur_neuf():
    """Compteur de tentatives de connexion (en mémoire) remis à zéro."""
    from app.services.limitation import limiteur_connexion

    limiteur_connexion.reinitialiser()


@pytest.fixture
def session():
    # Une seule connexion, utilisable hors de son fil (`run_in_threadpool`), comme en service.
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    with factory() as session:
        seed_catalogue(session)
        session.commit()
        yield session
