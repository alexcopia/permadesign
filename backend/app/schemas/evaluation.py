from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

# Les 12 ombelles de la fleur de l'habitat permacole (glossaire méthodologique §2).
OMBELLES = [
    "biosource",
    "climat",
    "localite",
    "biodiversite",
    "sante_environnementale",
    "autosuffisance_alimentaire",
    "autonomie_energetique",
    "autonomie_eau",
    "autonomie_technologique",
    "social",
    "competences",
    "permacircularite",
]

NoteOmbelle = Literal["A", "B", "C", "D", "E", "F", "G"]


class IndicateursRequest(BaseModel):
    """Appel debounce : numéro de séquence côté client, modèle+version au contrat (spec 11)."""

    sequence: int


class IndicateursOut(BaseModel):
    sequence: int
    modele: str
    version: str
    financier: float  # coût prévisionnel, €
    ecologique: NoteOmbelle
    autonomie: float  # 0..1
    temps_travail_h_an: float
    rendement_kg_an: float


class NoteOmbelleOut(BaseModel):
    note: NoteOmbelle
    points_positifs: list[str]
    points_negatifs: list[str]


class NotationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    scenario_id: int
    modele: str
    version: str
    notes: dict[str, NoteOmbelleOut]
    timestamp: datetime
