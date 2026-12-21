"""réponses aux commentaires (fils de discussion à un niveau)

Revision ID: 0015
Revises: 0014
Create Date: 2026-12-20 23:45:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0015'
down_revision: Union[str, Sequence[str], None] = '0014'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('commentaires', schema=None) as batch_op:
        batch_op.add_column(sa.Column('parent_id', sa.Integer(), nullable=True))
        batch_op.create_index(batch_op.f('ix_commentaires_parent_id'), ['parent_id'], unique=False)
        batch_op.create_foreign_key('fk_commentaires_parent_id', 'commentaires', ['parent_id'], ['id'])


def downgrade() -> None:
    with op.batch_alter_table('commentaires', schema=None) as batch_op:
        batch_op.drop_constraint('fk_commentaires_parent_id', type_='foreignkey')
        batch_op.drop_index(batch_op.f('ix_commentaires_parent_id'))
        batch_op.drop_column('parent_id')
