from typing import Literal

from pydantic import BaseModel, Field

from .element import ElementOut, PrimitiveGeometrique


class ImportElementIn(BaseModel):
    """Un élément à importer. `coords` = liste de paires : [lat, lon] si le
    système est 'gps', [x, y] (grille) sinon. 1 paire = point ; ≥3 = polygone ;
    2 = ligne (sauf si `primitive` est fournie). `type` = slug de catalogue
    (défaut : element_libre) ; s'il est incompatible avec la primitive, l'élément
    est importé en élément libre avec un avertissement."""

    type: str | None = None
    nom: str | None = None
    attributs: dict = Field(default_factory=dict)
    primitive: PrimitiveGeometrique | None = None
    coords: list[tuple[float, float]] = Field(default_factory=list)
    reference_externe: str | None = None
    reference_produit: str | None = None


class ImportRequest(BaseModel):
    systeme: Literal["gps", "grille"] = "gps"
    elements: list[ImportElementIn] = Field(default_factory=list)
    # Nom de la perspective à créer avec les éléments importés (ex. nom du
    # fichier). Tronqué et dédoublonné côté serveur ; None = pas de perspective.
    perspective_nom: str | None = None


class ImportResultat(BaseModel):
    crees: list[ElementOut] = Field(default_factory=list)
    avertissements: list[str] = Field(default_factory=list)
    # Nom (dédoublonné) de la perspective créée, le cas échéant.
    perspective: str | None = None
