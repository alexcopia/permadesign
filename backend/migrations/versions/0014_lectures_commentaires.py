"""lectures des commentaires (notification des non-lus, par utilisateur)

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-20 23:24:42.593312

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0014'
down_revision: Union[str, Sequence[str], None] = '0013'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('lectures_commentaires',
    sa.Column('commentaire_id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('lu_le', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['commentaire_id'], ['commentaires.id'], ),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ),
    sa.PrimaryKeyConstraint('commentaire_id', 'user_id')
    )


def downgrade() -> None:
    op.drop_table('lectures_commentaires')
