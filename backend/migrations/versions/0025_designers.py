"""designers : droit d'exporter vers l'ERP, export lié à un habitat, lien de lecture

Les livraisons d'avant portaient un libellé d'étape : il reste lisible dans leur trace.

Revision ID: 0025
Revises: 0024
Create Date: 2026-12-28 10:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


# revision identifiers, used by Alembic.
revision: str = '0025'
down_revision: Union[str, Sequence[str], None] = '0024'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('users', sa.Column('est_designer', sa.Boolean(), nullable=False, server_default='0'))
    with op.batch_alter_table('livraisons_version', schema=None) as batch_op:
        batch_op.alter_column('etape_id', new_column_name='habitat_id')
        batch_op.alter_column('etape_libelle', new_column_name='habitat_libelle')
        batch_op.add_column(sa.Column('empreinte_acces', sa.String(), nullable=True))
        batch_op.create_index(batch_op.f('ix_livraisons_version_empreinte_acces'), ['empreinte_acces'], unique=True)


def downgrade() -> None:
    with op.batch_alter_table('livraisons_version', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_livraisons_version_empreinte_acces'))
        batch_op.drop_column('empreinte_acces')
        batch_op.alter_column('habitat_libelle', new_column_name='etape_libelle')
        batch_op.alter_column('habitat_id', new_column_name='etape_id')
    op.drop_column('users', 'est_designer')
