"""territoires : échelle des terrains et des types du catalogue

Les terrains existants restent des terrains. Les types de l'eau, du relief et des
chemins se posent désormais aux deux échelles ; ceux propres au territoire sont ajoutés
par `seed_catalogue`.

Revision ID: 0024
Revises: 0023
Create Date: 2026-12-23 02:30:00

"""
import json
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


# revision identifiers, used by Alembic.
revision: str = '0024'
down_revision: Union[str, Sequence[str], None] = '0023'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

AUX_DEUX_ECHELLES = (
    'mare', 'fosse', 'noue', 'canal', 'baissiere', 'zone_baissieres', 'source', 'ruisseau',
    'ligne_niveau', 'zone_pentue', 'fleche_pente', 'chemin', 'zone_sol', 'element_libre', 'groupe',
)


def upgrade() -> None:
    op.add_column('terrains', sa.Column('echelle', sa.String(), nullable=False, server_default='terrain'))
    op.add_column(
        'types_catalogue', sa.Column('echelles', sa.JSON(), nullable=False, server_default='["terrain"]')
    )
    op.get_bind().execute(
        sa.text("UPDATE types_catalogue SET echelles = :e WHERE slug IN :slugs").bindparams(
            sa.bindparam('slugs', expanding=True)
        ),
        {"e": json.dumps(["terrain", "territoire"]), "slugs": list(AUX_DEUX_ECHELLES)},
    )


def downgrade() -> None:
    op.drop_column('types_catalogue', 'echelles')
    op.drop_column('terrains', 'echelle')
