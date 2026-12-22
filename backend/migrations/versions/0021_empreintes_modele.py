"""Empreintes par ouvrage : ne recalculer que le modelé de ceux qui changent.

Revision ID: 0021
Revises: 0020
Create Date: 2026-12-22 23:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0021'
down_revision: Union[str, Sequence[str], None] = '0020'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('modeles_terrain', sa.Column('empreinte_entrees', sa.String(), nullable=True))
    op.add_column('modeles_terrain', sa.Column('empreinte_patch', sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column('modeles_terrain', 'empreinte_patch')
    op.drop_column('modeles_terrain', 'empreinte_entrees')
