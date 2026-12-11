import os

# Jamais d'appel réseau au fournisseur d'altimétrie IGN dans les tests.
os.environ["PERMADESIGN_ALTIMETRIE"] = "mock"

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.models import Base
from app.seed import seed_catalogue


@pytest.fixture(autouse=True)
def depot_snapshots_isole(tmp_path, monkeypatch):
    """Points de contrôle / export ERP dans un dépôt jetable, jamais dans
    backend/snapshots (dépôt réel)."""
    from app.services import snapshots

    monkeypatch.setattr(snapshots, "SNAPSHOTS_DIR", tmp_path / "snapshots")


@pytest.fixture
def session():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    with factory() as session:
        seed_catalogue(session)
        session.commit()
        yield session
