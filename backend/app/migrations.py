"""Application des migrations Alembic au démarrage (remplace create_all).

Une base créée avant l'adoption d'Alembic (via ``create_all``) a déjà toutes
ses tables mais pas de version ``alembic_version`` (table absente ou vide) : on la
marque alors comme étant au schéma initial (``stamp``) au lieu de rejouer la création.
"""

import logging
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import Engine, inspect, text

journal = logging.getLogger(__name__)

ALEMBIC_INI = Path(__file__).resolve().parent.parent / "alembic.ini"
REVISION_INITIALE = "0001"


def config_alembic() -> Config:
    return Config(str(ALEMBIC_INI))


def appliquer_migrations(engine: Engine) -> None:
    cfg = config_alembic()
    with engine.begin() as connexion:
        cfg.attributes["connection"] = connexion
        tables = set(inspect(connexion).get_table_names()) - {"alembic_version"}
        # Table de version absente, ou présente mais vide (créée par un outil
        # Alembic sans révision appliquée) : la base n'est pas suivie.
        version = (
            connexion.execute(text("SELECT version_num FROM alembic_version")).first()
            if "alembic_version" in inspect(connexion).get_table_names()
            else None
        )
        if tables and version is None:
            journal.warning(
                "Base antérieure à Alembic : marquée au schéma initial (%s).",
                REVISION_INITIALE,
            )
            command.stamp(cfg, REVISION_INITIALE)
        command.upgrade(cfg, "head")
