"""éléments naturels du terrain préexistants (CMP) par défaut, zones toujours GNR

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-22 17:00:00

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = '0019'
down_revision: Union[str, Sequence[str], None] = '0018'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

NATURELS = "('source', 'ruisseau', 'ligne_niveau', 'zone_pentue', 'fleche_pente')"
ZONES = "(SELECT slug FROM types_catalogue WHERE est_zone IS NOT NULL)"


def upgrade() -> None:
    # Seul l'ancien défaut (GNR) est repris : une autre catégorie a été choisie.
    op.execute(
        f"UPDATE types_catalogue SET categorie_erp_defaut = 'CMP'"
        f" WHERE slug IN {NATURELS} AND categorie_erp_defaut = 'GNR'"
    )
    op.execute(
        f"UPDATE elements SET categorie_erp = 'CMP'"
        f" WHERE type_catalogue IN {NATURELS} AND categorie_erp = 'GNR'"
    )
    op.execute("UPDATE types_catalogue SET categorie_erp_defaut = 'GNR' WHERE est_zone IS NOT NULL")
    op.execute(
        f"UPDATE elements SET categorie_erp = 'GNR'"
        f" WHERE type_catalogue IN {ZONES} AND categorie_erp <> 'GNR'"
    )


def downgrade() -> None:
    # Les éléments gardent leur catégorie : rien ne distingue un CMP choisi.
    op.execute(
        f"UPDATE types_catalogue SET categorie_erp_defaut = 'GNR'"
        f" WHERE slug IN {NATURELS} AND categorie_erp_defaut = 'CMP'"
    )
