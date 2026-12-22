"""éléments supprimés restaurables, identifiants d'éléments jamais réattribués

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-22 15:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0018'
down_revision: Union[str, Sequence[str], None] = '0017'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'elements_supprimes',
        sa.Column('element_id', sa.Integer(), autoincrement=False, nullable=False),
        sa.Column('scenario_id', sa.Integer(), nullable=True),
        sa.Column('terrain_id', sa.Integer(), nullable=True),
        sa.Column('contenu', sa.JSON(), nullable=False),
        sa.Column('supprime_le', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['scenario_id'], ['scenarios.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['terrain_id'], ['terrains.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('element_id'),
    )
    with op.batch_alter_table('elements_supprimes', schema=None) as batch_op:
        batch_op.create_index(
            batch_op.f('ix_elements_supprimes_scenario_id'), ['scenario_id'], unique=False
        )
        batch_op.create_index(
            batch_op.f('ix_elements_supprimes_terrain_id'), ['terrain_id'], unique=False
        )
    # AUTOINCREMENT ne s'ajoute pas à une table SQLite existante : elle est
    # recréée à l'identique (copie + renommage).
    with op.batch_alter_table(
        'elements', recreate='always', table_kwargs={'sqlite_autoincrement': True}
    ):
        pass


def downgrade() -> None:
    with op.batch_alter_table(
        'elements', recreate='always', table_kwargs={'sqlite_autoincrement': False}
    ):
        pass
    op.drop_table('elements_supprimes')
