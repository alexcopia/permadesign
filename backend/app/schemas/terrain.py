import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


# Code court : 3 ou 4 lettres majuscules, éventuellement suivies d'un numéro.
MOTIF_CODE = r"^[A-Z]{3,4}[0-9]*$"


def _valider_code(code: str | None) -> str | None:
    """Normalise (majuscules, sans espaces) et valide un code saisi."""
    if code is None or not code.strip():
        return None
    code = code.strip().upper()
    if not re.fullmatch(MOTIF_CODE, code):
        raise ValueError("Le code doit compter 3 ou 4 lettres, éventuellement suivies d'un numéro (ex. TLOD, TST2)")
    return code


# Terrain de conception, ou territoire (domaine, commune) qui en rassemble.
Echelle = Literal["terrain", "territoire"]


class TerrainCreate(BaseModel):
    nom: str = Field(min_length=1)
    echelle: Echelle = "terrain"
    # Trigramme / quadrigramme ; proposé d'après le nom s'il est omis.
    code: str | None = None
    # Mode point : ancrage GPS direct. Mode parcelle : polygone GPS tracé sur la
    # carte, converti en contour de grille côté serveur. Au moins l'un des deux.
    ancrage_lat: float | None = Field(default=None, ge=-90, le=90)
    ancrage_lon: float | None = Field(default=None, ge=-180, le=180)
    contour_gps: list[tuple[float, float]] | None = None  # [[lat, lon], ...], min 3

    @model_validator(mode="after")
    def _valider_source(self):
        self.code = _valider_code(self.code)
        if self.contour_gps is not None:
            if len(self.contour_gps) < 3:
                raise ValueError("Le contour de parcelle doit comporter au moins 3 points")
            for lat, lon in self.contour_gps:
                if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                    raise ValueError("Coordonnées de contour hors bornes")
        elif self.ancrage_lat is None or self.ancrage_lon is None:
            raise ValueError("Fournir un contour de parcelle ou un point d'ancrage GPS")
        if self.echelle == "territoire" and self.contour_gps is None:
            raise ValueError("Un territoire se délimite par un contour")
        return self


class TerrainUpdate(BaseModel):
    nom: str | None = None
    code: str | None = None
    taille_cellule_m: float | None = Field(default=None, gt=0)
    rotation_deg: float | None = None

    @model_validator(mode="after")
    def _normaliser_code(self):
        self.code = _valider_code(self.code)
        return self


class LimitesUpdate(BaseModel):
    """Ajustement des limites d'un terrain (vue « Limites du terrain »).

    `translation_*_m` : déplacement du polygone entier (mètres, est/nord). Il est
    appliqué en déplaçant le point d'ancrage : les éléments, flux et annotations
    (en coordonnées de grille relatives à l'ancrage) suivent donc la même
    translation, dans tous les scénarios. `contour` : sommets en coordonnées de
    grille, exprimés **après** translation.
    """

    contour: list[tuple[float, float]] = Field(min_length=3)
    translation_est_m: float = 0.0
    translation_nord_m: float = 0.0


class TerrainOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    nom: str
    code: str
    echelle: Echelle
    ancrage_lat: float
    ancrage_lon: float
    taille_cellule_m: float
    rotation_deg: float
    contour: list[tuple[float, float]] | None
    owner_id: int | None


class MntOut(BaseModel):
    """Métadonnées du MNT d'un terrain ; les altitudes (float32 LE, ligne 0 au
    nord) se lisent à part, en binaire (GET /terrains/{id}/mnt/altitudes)."""

    model_config = ConfigDict(from_attributes=True)

    terrain_id: int
    source: str
    pas_m: float
    origine_est_m: float
    origine_nord_m: float
    nb_colonnes: int
    nb_lignes: int
    alt_min: float
    alt_max: float
    importe_le: datetime


class CodeProposeOut(BaseModel):
    code: str
