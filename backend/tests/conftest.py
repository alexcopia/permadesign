import os

# Jamais d'appel réseau au fournisseur d'altimétrie IGN dans les tests.
os.environ["PERMADESIGN_ALTIMETRIE"] = "mock"

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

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
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    with factory() as session:
        seed_catalogue(session)
        session.commit()
        yield session
