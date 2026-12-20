"""versions de scenario immuables (triggers)

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-20 19:00:00.000000

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = '0009'
down_revision: Union[str, Sequence[str], None] = '0008'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # La base refuse toute modification ou suppression d'une version (même en SQL direct).
    op.execute(
        "CREATE TRIGGER versions_scenario_sans_modification BEFORE UPDATE ON versions_scenario "
        "BEGIN SELECT RAISE(ABORT, 'Version de scénario immuable : modification refusée'); END"
    )
    op.execute(
        "CREATE TRIGGER versions_scenario_sans_suppression BEFORE DELETE ON versions_scenario "
        "BEGIN SELECT RAISE(ABORT, 'Version de scénario immuable : suppression refusée'); END"
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.execute("DROP TRIGGER IF EXISTS versions_scenario_sans_suppression")
    op.execute("DROP TRIGGER IF EXISTS versions_scenario_sans_modification")
