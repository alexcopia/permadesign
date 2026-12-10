"""Garde-fous d'infrastructure : migrations Alembic et secret JWT."""

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import create_engine, inspect

from app.config import SECRET_DEV, charger_secret
from app.migrations import appliquer_migrations
from app.models import Base


def test_migrations_alignees_sur_les_modeles():
    # Toute évolution des modèles doit s'accompagner d'une migration :
    # après `upgrade head`, aucun écart avec les métadonnées.
    engine = create_engine("sqlite://")
    appliquer_migrations(engine)
    with engine.connect() as connexion:
        ecarts = compare_metadata(MigrationContext.configure(connexion), Base.metadata)
    assert ecarts == [], f"Migration manquante : {ecarts}"


def test_base_anterieure_a_alembic_est_marquee():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    appliquer_migrations(engine)  # ne doit pas tenter de recréer les tables
    assert "alembic_version" in inspect(engine).get_table_names()


def test_secret_obligatoire_en_production():
    with pytest.raises(RuntimeError):
        charger_secret({"PERMADESIGN_ENV": "production"})
    with pytest.raises(RuntimeError):
        charger_secret({"PERMADESIGN_ENV": "production", "PERMADESIGN_SECRET": SECRET_DEV})
    with pytest.raises(RuntimeError):
        charger_secret({"PERMADESIGN_ENV": "production", "PERMADESIGN_SECRET": "court"})
    fort = "x" * 40
    assert charger_secret({"PERMADESIGN_ENV": "production", "PERMADESIGN_SECRET": fort}) == fort


def test_secret_par_defaut_en_dev():
    assert charger_secret({}) == SECRET_DEV
