"""Garde-fous d'infrastructure : migrations Alembic et secret JWT."""

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import create_engine, text

from app.config import SECRET_DEV, charger_secret
from app.migrations import appliquer_migrations, config_alembic
from app.models import Base



def test_migrations_alignees_sur_les_modeles():
    # Toute évolution des modèles doit s'accompagner d'une migration :
    # après `upgrade head`, aucun écart avec les métadonnées.
    engine = create_engine("sqlite://")
    appliquer_migrations(engine)
    with engine.connect() as connexion:
        ecarts = compare_metadata(MigrationContext.configure(connexion), Base.metadata)
    assert ecarts == [], f"Migration manquante : {ecarts}"


@pytest.mark.parametrize(
    "retirer_version",
    ["DROP TABLE alembic_version", "DELETE FROM alembic_version"],
    ids=["table_absente", "table_vide"],
)
def test_base_anterieure_a_alembic_est_marquee(retirer_version):
    # Base au schéma initial (0001) mais sans suivi Alembic, comme celles créées
    # par create_all avant l'introduction des migrations (table de version
    # absente, ou vide si un outil Alembic l'a créée sans révision).
    engine = create_engine("sqlite://")
    cfg = config_alembic()
    with engine.begin() as connexion:
        cfg.attributes["connection"] = connexion
        command.upgrade(cfg, "0001")
        connexion.execute(text(retirer_version))
    appliquer_migrations(engine)  # marque 0001 puis applique les suivantes
    with engine.connect() as connexion:
        ecarts = compare_metadata(MigrationContext.configure(connexion), Base.metadata)
    assert ecarts == []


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
