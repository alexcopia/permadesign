"""modele du terrain (deblai / remblai des ouvrages)

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-19 19:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0006'
down_revision: Union[str, Sequence[str], None] = '0005'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table('modeles_terrain',
    sa.Column('element_id', sa.Integer(), nullable=False),
    sa.Column('scenario_id', sa.Integer(), nullable=False),
    sa.Column('ordre', sa.Integer(), nullable=False),
    sa.Column('pas_m', sa.Float(), nullable=False),
    sa.Column('origine_est_m', sa.Float(), nullable=False),
    sa.Column('origine_nord_m', sa.Float(), nullable=False),
    sa.Column('nb_colonnes', sa.Integer(), nullable=False),
    sa.Column('nb_lignes', sa.Integer(), nullable=False),
    sa.Column('deltas', sa.LargeBinary(), nullable=False),
    sa.Column('deblai_m3', sa.Float(), nullable=False),
    sa.Column('remblai_m3', sa.Float(), nullable=False),
    sa.Column('cote_cible_m', sa.Float(), nullable=True),
    sa.Column('calcule_le', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['element_id'], ['elements.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['scenario_id'], ['scenarios.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('element_id')
    )
    with op.batch_alter_table('modeles_terrain', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_modeles_terrain_scenario_id'), ['scenario_id'], unique=False)
    with op.batch_alter_table('scenarios', schema=None) as batch_op:
        batch_op.add_column(sa.Column('empreinte_modele', sa.String(), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('scenarios', schema=None) as batch_op:
        batch_op.drop_column('empreinte_modele')
    with op.batch_alter_table('modeles_terrain', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_modeles_terrain_scenario_id'))
    op.drop_table('modeles_terrain')
