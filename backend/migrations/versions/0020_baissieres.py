"""baissières : dimensions, trop-plein, numéro et hypothèses hydrauliques ; case « sur courbe de niveau » retirée

Revision ID: 0020
Revises: 0019
Create Date: 2026-12-22 21:00:00

"""
import json
from collections import defaultdict
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


# revision identifiers, used by Alembic.
revision: str = '0020'
down_revision: Union[str, Sequence[str], None] = '0019'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

ANCIEN_SCHEMA = [
    {"cle": "profondeur_m", "libelle": "Profondeur", "type": "nombre", "unite": "m"},
    {"cle": "largeur_m", "libelle": "Largeur", "type": "nombre", "unite": "m"},
    {"cle": "sur_courbe_niveau", "libelle": "Sur courbe de niveau", "type": "booleen"},
]
NOUVEAU_SCHEMA = [
    {"cle": "numero", "libelle": "Numéro (BS)", "type": "nombre", "decimales": 0, "min": 1, "masque": True},
    {
        "cle": "largeur_m", "libelle": "Largeur", "type": "nombre", "unite": "m", "decimales": 2, "min": 0.2,
        "aide": "Habituellement 0,6 à 1,5 m",
    },
    {
        "cle": "profondeur_m", "libelle": "Profondeur", "type": "nombre", "unite": "m", "decimales": 2, "min": 0.05,
        "aide": "Habituellement 0,3 à 0,5 m",
    },
    {
        "cle": "hauteur_bourrelet_m", "libelle": "Hauteur du bourrelet (tertre)", "type": "nombre", "unite": "m",
        "decimales": 2, "min": 0.05, "aide": "Fait de la terre extraite : plus il est haut, plus il est étroit",
    },
    {
        "cle": "largeur_trop_plein_m", "libelle": "Largeur du trop-plein", "type": "nombre", "unite": "m",
        "decimales": 2, "min": 0.1, "aide": "Vide : 1 m",
    },
    {
        "cle": "trop_plein", "libelle": "Trop-plein à l'extrémité", "type": "liste", "choix": ["A", "B"],
        "aide": "Point de sortie de l'eau en excès, où le bourrelet s'interrompt",
    },
    {
        "cle": "surface_alimentation_m2",
        "libelle": "Surface d'alimentation",
        "type": "nombre",
        "unite": "m²",
        "decimales": 0,
        "min": 1,
        "aide": "À préciser si l'eau vient de plus loin que le relief importé",
        "groupe": "hydraulique",
    },
    {
        "cle": "occupation",
        "libelle": "Occupation du sol en amont",
        "type": "liste",
        "choix": ["Boisé", "Pâturé", "Cultivé"],
        "groupe": "hydraulique",
    },
    {
        "cle": "type_sol",
        "libelle": "Type de sol",
        "type": "liste",
        "choix": ["Sableux", "Crayeux", "Limono-argileux", "Argileux compact"],
        "groupe": "hydraulique",
    },
    {
        "cle": "infiltration_mm_h",
        "libelle": "Vitesse d'infiltration",
        "type": "nombre",
        "unite": "mm/h",
        "decimales": 1,
        "min": 0,
        "aide": "Mesurée sur place de préférence (essai d'infiltration)",
        "groupe": "hydraulique",
    },
    {
        "cle": "formule_tc",
        "libelle": "Temps de concentration",
        "type": "liste",
        "choix": ["Cemagref", "Giandotti", "Kirpich", "Mockus", "Passini", "Turazza", "Ventura"],
        "groupe": "hydraulique",
    },
    {
        "cle": "duree_pluie_min",
        "libelle": "Durée de l'averse (volumes)",
        "type": "nombre",
        "unite": "min",
        "decimales": 0,
        "min": 6,
        "max": 1440,
        "groupe": "hydraulique",
    },
    {
        "cle": "region_pluie",
        "libelle": "Région de pluviométrie",
        "type": "liste",
        "choix": ["I", "II", "III"],
        "aide": "I : moitié nord et Bretagne ; II : sud-ouest et est ; III : Méditerranée",
        "groupe": "hydraulique",
    },
    {
        "cle": "montana_a10",
        "libelle": "Montana a, 10 ans",
        "type": "nombre",
        "unite": "mm/min",
        "decimales": 3,
        "min": 0,
        "groupe": "hydraulique",
    },
    {
        "cle": "montana_b10",
        "libelle": "Montana b, 10 ans",
        "type": "nombre",
        "decimales": 3,
        "min": 0,
        "max": 0.99,
        "groupe": "hydraulique",
    },
    {
        "cle": "montana_a100",
        "libelle": "Montana a, 100 ans",
        "type": "nombre",
        "unite": "mm/min",
        "decimales": 3,
        "min": 0,
        "groupe": "hydraulique",
    },
    {
        "cle": "montana_b100",
        "libelle": "Montana b, 100 ans",
        "type": "nombre",
        "decimales": 3,
        "min": 0,
        "max": 0.99,
        "aide": "Coefficients de la station Météo-France la plus proche, si vous les avez",
        "groupe": "hydraulique",
    },
    {"cle": "signature", "libelle": "Tracé automatique", "type": "texte", "masque": True},
]


def _changer_schema(schema: list[dict]) -> None:
    op.get_bind().execute(
        sa.text("UPDATE types_catalogue SET schema_attributs = :s WHERE slug = 'baissiere'"),
        {"s": json.dumps(schema, ensure_ascii=False)},
    )


def _attributs(valeur: str | None) -> dict:
    return json.loads(valeur) if valeur else {}


def upgrade() -> None:
    _changer_schema(NOUVEAU_SCHEMA)
    bind = op.get_bind()
    # Les baissières en place gardent leur tracé et leurs dimensions ; elles
    # reçoivent un numéro. Leur trop-plein reste à choisir : il change leur
    # bourrelet, donc le relief du design.
    numeros: dict[int | None, int] = defaultdict(int)
    lignes = bind.execute(
        sa.text("SELECT id, scenario_id, attributs FROM elements WHERE type_catalogue = 'baissiere' ORDER BY id")
    ).all()
    for id_, scenario_id, brut in lignes:
        attributs = _attributs(brut)
        attributs.pop("sur_courbe_niveau", None)
        if scenario_id is not None:
            numeros[scenario_id] += 1
            attributs["numero"] = numeros[scenario_id]
        bind.execute(
            sa.text("UPDATE elements SET attributs = :a WHERE id = :id"),
            {"a": json.dumps(attributs, ensure_ascii=False), "id": id_},
        )
    # Suppressions encore annulables : une fois rendues, elles doivent rester
    # modifiables (une clé hors schéma est refusée).
    for id_, brut in bind.execute(sa.text("SELECT element_id, contenu FROM elements_supprimes")).all():
        contenu = json.loads(brut)
        attributs = (contenu.get("element") or {}).get("attributs") or {}
        if attributs.pop("sur_courbe_niveau", None) is not None:
            bind.execute(
                sa.text("UPDATE elements_supprimes SET contenu = :c WHERE element_id = :id"),
                {"c": json.dumps(contenu, ensure_ascii=False), "id": id_},
            )


def downgrade() -> None:
    _changer_schema(ANCIEN_SCHEMA)
    bind = op.get_bind()
    anciennes = {c["cle"] for c in ANCIEN_SCHEMA}
    for id_, brut in bind.execute(
        sa.text("SELECT id, attributs FROM elements WHERE type_catalogue = 'baissiere'")
    ).all():
        attributs = {c: v for c, v in _attributs(brut).items() if c in anciennes}
        bind.execute(
            sa.text("UPDATE elements SET attributs = :a WHERE id = :id"),
            {"a": json.dumps(attributs, ensure_ascii=False), "id": id_},
        )
