"""Garde-fous d'infrastructure : migrations Alembic et secret JWT."""

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import create_engine, inspect

from app.config import SECRET_DEV, charger_secret
from app.migrations import appliquer_migrations
from app.models import Base

# Tables créées par les migrations postérieures au schéma initial.
TABLES_APRES_0001 = {"mnt_terrains"}


def test_migrations_alignees_sur_les_modeles():
    # Toute évolution des modèles doit s'accompagner d'une migration :
    # après `upgrade head`, aucun écart avec les métadonnées.
    engine = create_engine("sqlite://")
    appliquer_migrations(engine)
    with engine.connect() as connexion:
        ecarts = compare_metadata(MigrationContext.configure(connexion), Base.metadata)
    assert ecarts == [], f"Migration manquante : {ecarts}"


def test_base_anterieure_a_alembic_est_marquee():
    # Base créée par create_all avant Alembic, donc au schéma initial (0001) :
    # sans les tables ajoutées par les migrations suivantes.
    engine = create_engine("sqlite://")
    tables_0001 = [t for t in Base.metadata.sorted_tables if t.name not in TABLES_APRES_0001]
    Base.metadata.create_all(engine, tables=tables_0001)
    appliquer_migrations(engine)  # marque 0001 puis applique les suivantes
    tables = inspect(engine).get_table_names()
    assert "alembic_version" in tables
    assert TABLES_APRES_0001 <= set(tables)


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
