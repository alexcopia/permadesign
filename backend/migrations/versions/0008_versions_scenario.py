"""versions des scenarios et filiation

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-20 17:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0008'
down_revision: Union[str, Sequence[str], None] = '0007'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table('versions_scenario',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('scenario_id', sa.Integer(), nullable=False),
    sa.Column('version', sa.String(), nullable=False),
    sa.Column('nom', sa.String(), nullable=False),
    sa.Column('description', sa.String(), nullable=True),
    sa.Column('origine', sa.String(), nullable=False),
    sa.Column('contenu', sa.JSON(), nullable=False),
    sa.Column('empreinte', sa.String(), nullable=False),
    sa.Column('auteur_id', sa.Integer(), nullable=True),
    sa.Column('cree_le', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['auteur_id'], ['users.id'], ),
    sa.ForeignKeyConstraint(['scenario_id'], ['scenarios.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('scenario_id', 'version', name='uq_version_scenario')
    )
    with op.batch_alter_table('versions_scenario', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_versions_scenario_scenario_id'), ['scenario_id'], unique=False)

    with op.batch_alter_table('scenarios', schema=None) as batch_op:
        batch_op.add_column(sa.Column('description', sa.String(), nullable=True))
        batch_op.add_column(sa.Column('version_origine_id', sa.Integer(), nullable=True))
        batch_op.create_foreign_key(
            'fk_scenarios_version_origine_id', 'versions_scenario', ['version_origine_id'], ['id'],
            ondelete='SET NULL',
        )

    # Description des scénarios existants : les copies faites par l'ancienne
    # duplication gardent le lien de leurs éléments vers l'original (origine_id).
    connexion = op.get_bind()
    parents = dict(
        connexion.execute(
            sa.text(
                "SELECT e.scenario_id, MIN(o.scenario_id) FROM elements e "
                "JOIN elements o ON o.id = e.origine_id "
                "WHERE e.scenario_id IS NOT NULL AND o.scenario_id IS NOT NULL "
                "AND o.scenario_id != e.scenario_id GROUP BY e.scenario_id"
            )
        ).all()
    )
    noms = dict(connexion.execute(sa.text("SELECT id, nom FROM scenarios")).all())
    for id_ in noms:
        parent = parents.get(id_)
        description = f"Dérivé de « {noms[parent]} »" if parent in noms else "Scénario initial"
        connexion.execute(
            sa.text("UPDATE scenarios SET description = :d WHERE id = :id"), {"d": description, "id": id_}
        )


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('scenarios', schema=None) as batch_op:
        batch_op.drop_constraint('fk_scenarios_version_origine_id', type_='foreignkey')
        batch_op.drop_column('version_origine_id')
        batch_op.drop_column('description')
    with op.batch_alter_table('versions_scenario', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_versions_scenario_scenario_id'))
    op.drop_table('versions_scenario')
