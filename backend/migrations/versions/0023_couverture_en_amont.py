"""baissières : la couverture du sol en amont suit les zones permacoles

Mêmes choix que la couverture du sol des zones permacoles, à la place des trois
occupations du tableau du Sétra.

Revision ID: 0023
Revises: 0022
Create Date: 2026-12-22 23:58:00

"""
import json
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


# revision identifiers, used by Alembic.
revision: str = '0023'
down_revision: Union[str, Sequence[str], None] = '0022'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

ANCIEN = {
    "cle": "occupation",
    "libelle": "Occupation du sol en amont",
    "type": "liste",
    "choix": ["Boisé", "Pâturé", "Cultivé"],
    "groupe": "hydraulique",
}
AIDES = {
    "Boisé": "Bois et forêt",
    "Prairie": "Prairie, pâturage",
    "Autres cultures": "Céréales, semis dense, engrais verts",
    "Cultures sarclées": "Cultures en rangs espacés, non paillés",
    "Semi-perméable": "Chemin en graviers, terre battue, pavés drainants, dalle gazon",
    "Imperméable": "Toiture, béton, enrobé, roche affleurante",
}
NOUVEAU = {
    "cle": "occupation",
    "libelle": "Couverture du sol en amont",
    "type": "liste",
    "choix": list(AIDES),
    "aides_choix": AIDES,
    "aide": "Vide : d'après les zones permacoles du bassin ; prairie ailleurs",
    "groupe": "hydraulique",
}
# Mêmes coefficients de ruissellement de part et d'autre.
NOUVELLES_VALEURS = {"Pâturé": "Prairie", "Cultivé": "Cultures sarclées"}
# Au retour, l'ancienne occupation la plus proche.
ANCIENNES_VALEURS = {
    "Prairie": "Pâturé",
    "Autres cultures": "Cultivé",
    "Cultures sarclées": "Cultivé",
    "Semi-perméable": "Cultivé",
    "Imperméable": "Cultivé",
}
TYPES = "('baissiere', 'zone_baissieres')"


def _remplacer(champ: dict, valeurs: dict[str, str]) -> None:
    bind = op.get_bind()
    # Aucune ligne sur une base neuve : le catalogue est posé après les migrations.
    for slug, brut in bind.execute(
        sa.text(f"SELECT slug, schema_attributs FROM types_catalogue WHERE slug IN {TYPES}")
    ).all():
        schema = [champ if c["cle"] == "occupation" else c for c in json.loads(brut)]
        bind.execute(
            sa.text("UPDATE types_catalogue SET schema_attributs = :s WHERE slug = :slug"),
            {"s": json.dumps(schema, ensure_ascii=False), "slug": slug},
        )
    for id_, brut in bind.execute(
        sa.text(f"SELECT id, attributs FROM elements WHERE type_catalogue IN {TYPES}")
    ).all():
        attributs = json.loads(brut) if brut else {}
        if attributs.get("occupation") in valeurs:
            attributs["occupation"] = valeurs[attributs["occupation"]]
            bind.execute(
                sa.text("UPDATE elements SET attributs = :a WHERE id = :id"),
                {"a": json.dumps(attributs, ensure_ascii=False), "id": id_},
            )


def upgrade() -> None:
    _remplacer(NOUVEAU, NOUVELLES_VALEURS)


def downgrade() -> None:
    _remplacer(ANCIEN, ANCIENNES_VALEURS)
