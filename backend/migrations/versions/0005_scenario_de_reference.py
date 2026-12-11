"""scenario de reference

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-11 16:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0005'
down_revision: Union[str, Sequence[str], None] = '0004'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table('scenarios', schema=None) as batch_op:
        batch_op.add_column(
            sa.Column('est_reference', sa.Boolean(), server_default='0', nullable=False)
        )
    # Données existantes : le premier scénario de chaque terrain devient sa référence.
    op.execute(
        "UPDATE scenarios SET est_reference = 1 WHERE id IN "
        "(SELECT MIN(id) FROM scenarios GROUP BY terrain_id)"
    )


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('scenarios', schema=None) as batch_op:
        batch_op.drop_column('est_reference')
