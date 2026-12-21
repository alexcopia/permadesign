"""commentaires des lecteurs aux designers (hors conception)

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-20 23:07:24.805758

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0013'
down_revision: Union[str, Sequence[str], None] = '0012'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('commentaires',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('scenario_id', sa.Integer(), nullable=False),
    sa.Column('element_id', sa.Integer(), nullable=True),
    sa.Column('texte', sa.String(), nullable=False),
    sa.Column('auteur_id', sa.Integer(), nullable=False),
    sa.Column('cree_le', sa.DateTime(timezone=True), nullable=False),
    sa.Column('traite', sa.Boolean(), nullable=False),
    sa.ForeignKeyConstraint(['auteur_id'], ['users.id'], ),
    sa.ForeignKeyConstraint(['element_id'], ['elements.id'], ),
    sa.ForeignKeyConstraint(['scenario_id'], ['scenarios.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('commentaires', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_commentaires_scenario_id'), ['scenario_id'], unique=False)



def downgrade() -> None:
    with op.batch_alter_table('commentaires', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_commentaires_scenario_id'))

    op.drop_table('commentaires')
