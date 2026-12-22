"""zones permacoles : type principal de couverture du sol

Revision ID: 0022
Revises: 0021
Create Date: 2026-12-22 23:45:00

"""
import json
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


# revision identifiers, used by Alembic.
revision: str = '0022'
down_revision: Union[str, Sequence[str], None] = '0021'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

COUVERTURE_SOL = {
    "cle": "couverture_sol",
    "libelle": "Couverture du sol principale",
    "type": "liste",
    "choix": ["Boisé", "Prairie", "Autres cultures", "Cultures sarclées", "Semi-perméable", "Imperméable"],
    "aides_choix": {
        "Boisé": "Bois et forêt",
        "Prairie": "Prairie, pâturage",
        "Autres cultures": "Céréales, semis dense, engrais verts",
        "Cultures sarclées": "Cultures en rangs espacés, non paillés",
        "Semi-perméable": "Chemin en graviers, terre battue, pavés drainants, dalle gazon",
        "Imperméable": "Toiture, béton, enrobé, roche affleurante",
    },
}


def _changer_schema(modifier) -> None:
    bind = op.get_bind()
    brut = bind.execute(
        sa.text("SELECT schema_attributs FROM types_catalogue WHERE slug = 'zone_permacole'")
    ).scalar()
    if brut is None:  # base neuve : le catalogue est posé après les migrations
        return
    bind.execute(
        sa.text("UPDATE types_catalogue SET schema_attributs = :s WHERE slug = 'zone_permacole'"),
        {"s": json.dumps(modifier(json.loads(brut)), ensure_ascii=False)},
    )


def upgrade() -> None:
    _changer_schema(lambda s: [c for c in s if c["cle"] != "couverture_sol"] + [COUVERTURE_SOL])


def downgrade() -> None:
    _changer_schema(lambda s: [c for c in s if c["cle"] != "couverture_sol"])
    # Une clé hors schéma serait refusée à la prochaine modification de la zone.
    bind = op.get_bind()
    for id_, brut in bind.execute(
        sa.text("SELECT id, attributs FROM elements WHERE type_catalogue = 'zone_permacole'")
    ).all():
        attributs = json.loads(brut) if brut else {}
        if "couverture_sol" in attributs:
            del attributs["couverture_sol"]
            bind.execute(
                sa.text("UPDATE elements SET attributs = :a WHERE id = :id"),
                {"a": json.dumps(attributs, ensure_ascii=False), "id": id_},
            )
