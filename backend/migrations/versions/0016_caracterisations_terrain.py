"""climat et pédologie mis en cache sur le terrain (spec 11.4)

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-21 10:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0016'
down_revision: Union[str, Sequence[str], None] = '0015'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'caracterisations_terrain',
        sa.Column('terrain_id', sa.Integer(), nullable=False),
        sa.Column('nature', sa.String(), nullable=False),
        sa.Column('valeurs', sa.JSON(), nullable=False),
        sa.Column('origine', sa.String(), nullable=False),
        sa.Column('source', sa.String(), nullable=False),
        sa.Column('empreinte', sa.String(), nullable=True),
        sa.Column('maj_le', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['terrain_id'], ['terrains.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('terrain_id', 'nature'),
    )


def downgrade() -> None:
    op.drop_table('caracterisations_terrain')
