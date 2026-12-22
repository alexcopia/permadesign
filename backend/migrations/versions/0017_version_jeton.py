"""version des jetons de session (révocation au changement de mot de passe)

Revision ID: 0017
Revises: 0016
Create Date: 2026-12-22 10:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0017'
down_revision: Union[str, Sequence[str], None] = '0016'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        'users', sa.Column('version_jeton', sa.Integer(), nullable=False, server_default='0')
    )


def downgrade() -> None:
    op.drop_column('users', 'version_jeton')
