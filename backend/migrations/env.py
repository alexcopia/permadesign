"""Environnement Alembic : cible = métadonnées des modèles SQLAlchemy."""

from alembic import context

from app.db import engine as moteur_defaut
from app.models import Base

config = context.config
target_metadata = Base.metadata


def _configurer(connexion) -> None:
    # render_as_batch : SQLite ne sait pas faire d'ALTER COLUMN, Alembic
    # recrée alors la table (copie + renommage) de façon transparente.
    context.configure(
        connection=connexion,
        target_metadata=target_metadata,
        render_as_batch=True,
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def executer_migrations_en_ligne() -> None:
    # Connexion fournie par l'appelant (app/migrations.py, tests) sinon le
    # moteur de l'application.
    connexion = config.attributes.get("connection")
    if connexion is not None:
        _configurer(connexion)
        return
    with moteur_defaut.connect() as connexion:
        _configurer(connexion)


if context.is_offline_mode():
    raise RuntimeError("Mode hors ligne non pris en charge : utiliser une base.")
executer_migrations_en_ligne()
