"""code court des terrains (trigramme / quadrigramme)

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-20 15:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

from app.services.codes import proposer_code


# revision identifiers, used by Alembic.
revision: str = '0007'
down_revision: Union[str, Sequence[str], None] = '0006'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table('terrains', schema=None) as batch_op:
        batch_op.add_column(sa.Column('code', sa.String(), nullable=True))
    # Terrains existants : code proposé d'après le nom, dans l'ordre de création.
    connexion = op.get_bind()
    pris: set[str] = set()
    for id_, nom in connexion.execute(sa.text("SELECT id, nom FROM terrains ORDER BY id")).all():
        code = proposer_code(nom, pris)
        pris.add(code)
        connexion.execute(sa.text("UPDATE terrains SET code = :code WHERE id = :id"), {"code": code, "id": id_})
    with op.batch_alter_table('terrains', schema=None) as batch_op:
        batch_op.alter_column('code', existing_type=sa.String(), nullable=False)
        batch_op.create_index(batch_op.f('ix_terrains_code'), ['code'], unique=True)


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('terrains', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_terrains_code'))
        batch_op.drop_column('code')
