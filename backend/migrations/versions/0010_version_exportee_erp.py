"""version exportee vers l'ERP (fusion des points de controle git)

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-20 18:10:27.344075

L'export ERP compare désormais l'état à la dernière version exportée
(`scenarios.version_export_erp_id`) et non plus au dernier commit du dépôt git
`backend/snapshots/`. Reprise : pour chaque scénario dont le dépôt contient un
instantané, cet instantané devient une version « Export ERP » (sinon le
prochain export recréerait dans l'ERP des objets qui y existent déjà).
"""
import hashlib
import json
import re
import subprocess
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0010'
down_revision: Union[str, Sequence[str], None] = '0009'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

DEPOT = Path(__file__).resolve().parents[2] / "snapshots"
# Champs de l'ancien instantané (point de contrôle) qui priment sur l'état actuel.
CHAMPS_ELEMENT = (
    "type_catalogue", "categorie_erp", "primitive_geometrique", "geometrie", "attributs",
    "nom", "description", "parent_id", "zone_permacole_id", "reference_externe",
)


def _git(*args: str) -> str | None:
    try:
        return subprocess.run(
            ["git", "-C", str(DEPOT), *args], capture_output=True, text=True, check=True
        ).stdout
    except (OSError, subprocess.CalledProcessError):
        return None


def _valeur(v):
    return v.isoformat() if isinstance(v, (datetime, date)) else v


def _lignes(connexion, table: sa.Table, *criteres) -> list[dict]:
    lignes = connexion.execute(sa.select(table).where(*criteres).order_by(table.c.id)).mappings()
    return [{k: _valeur(v) for k, v in ligne.items()} for ligne in lignes]


def _numero_suivant(pris: list[str]) -> str:
    if not pris:
        return "1.0"
    m = re.fullmatch(r"(.*?)(\d+)", pris[-1])
    candidat = f"{m.group(1)}{int(m.group(2)) + 1}" if m else f"{len(pris) + 1}.0"
    while candidat in pris:
        m = re.fullmatch(r"(.*?)(\d+)", candidat)
        candidat = f"{m.group(1)}{int(m.group(2)) + 1}"
    return candidat


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table('scenarios', schema=None) as batch_op:
        batch_op.add_column(sa.Column('version_export_erp_id', sa.Integer(), nullable=True))
        batch_op.create_foreign_key(
            'fk_scenarios_version_export_erp_id', 'versions_scenario', ['version_export_erp_id'],
            ['id'], ondelete='SET NULL',
        )

    if not (DEPOT / ".git").exists():
        return
    connexion = op.get_bind()
    meta = sa.MetaData()
    scenarios, elements, flux, versions = (
        sa.Table(nom, meta, autoload_with=connexion)
        for nom in ("scenarios", "elements", "flux", "versions_scenario")
    )
    for fichier in sorted(DEPOT.glob("scenario-*.json")):
        brut = _git("show", f"HEAD:{fichier.name}")
        if brut is None:
            continue  # jamais committé
        instantane = json.loads(brut)
        scenario = connexion.execute(
            sa.select(scenarios).where(scenarios.c.id == instantane["scenario"]["id"])
        ).mappings().first()
        if scenario is None:
            continue
        # Lignes complètes de l'état actuel (pour la consultation), où priment les
        # champs de l'instantané ; un élément supprimé depuis garde ceux-ci seuls.
        actuels = {e["id"]: e for e in _lignes(connexion, elements, elements.c.scenario_id == scenario["id"])}
        lignes_elements = []
        for e in instantane["elements"]:
            base = actuels.get(e["id"]) or {
                "id": e["id"], "scenario_id": scenario["id"], "terrain_id": None, "visible": True,
            }
            lignes_elements.append({**base, **{c: e.get(c) for c in CHAMPS_ELEMENT}})
        lignes_flux = [
            {**f, "scenario_id": scenario["id"], "visible": True} for f in instantane.get("flux", [])
        ]
        contenu = {
            "scenario": {
                "id": scenario["id"],
                "nom": scenario["nom"],
                "description": scenario["description"],
                "terrain_id": scenario["terrain_id"],
            },
            "elements": lignes_elements,
            "elements_terrain": _lignes(
                connexion, elements, elements.c.terrain_id == scenario["terrain_id"]
            ),
            "flux": lignes_flux,
            "perspectives": [],
            "annotations": [],
        }
        conception = {k: v for k, v in contenu.items() if k != "scenario"}
        empreinte = hashlib.sha256(
            json.dumps(conception, sort_keys=True, ensure_ascii=False, default=str).encode()
        ).hexdigest()
        date_commit = (_git("log", "-1", "--format=%cI", "--", fichier.name) or "").strip()
        pris = list(
            connexion.execute(
                sa.select(versions.c.version)
                .where(versions.c.scenario_id == scenario["id"])
                .order_by(versions.c.id)
            ).scalars()
        )
        version_id = connexion.execute(
            versions.insert().values(
                scenario_id=scenario["id"],
                version=_numero_suivant(pris),
                nom="Export ERP (repris des points de contrôle)",
                origine="export_erp",
                contenu=contenu,
                empreinte=empreinte,
                cree_le=datetime.fromisoformat(date_commit) if date_commit else datetime.now(timezone.utc),
            )
        ).inserted_primary_key[0]
        connexion.execute(
            scenarios.update()
            .where(scenarios.c.id == scenario["id"])
            .values(version_export_erp_id=version_id)
        )


def downgrade() -> None:
    """Downgrade schema."""
    # Les versions reprises restent (immuables) ; seul le lien disparaît.
    with op.batch_alter_table('scenarios', schema=None) as batch_op:
        batch_op.drop_constraint('fk_scenarios_version_export_erp_id', type_='foreignkey')
        batch_op.drop_column('version_export_erp_id')
