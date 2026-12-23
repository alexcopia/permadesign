from typing import Annotated, Literal, Union

from pydantic import BaseModel, Field


class GeometriePoint(BaseModel):
    type: Literal["point"]
    x: float
    y: float


class GeometrieCercle(BaseModel):
    type: Literal["cercle"]
    centre_x: float
    centre_y: float
    rayon: Annotated[float, Field(gt=0)]


class GeometrieEllipse(BaseModel):
    type: Literal["ellipse"]
    centre_x: float
    centre_y: float
    rayon_x: Annotated[float, Field(gt=0)]
    rayon_y: Annotated[float, Field(gt=0)]
    rotation: float = 0.0  # radians


class GeometriePolygone(BaseModel):
    type: Literal["polygone"]
    points: Annotated[list[tuple[float, float]], Field(min_length=3)]
    # Parties retirées de la surface (zones permacoles seulement, spec 5.3).
    # Omis s'il n'y en a pas : les empreintes des géométries sans trou ne changent pas.
    trous: Annotated[
        list[Annotated[list[tuple[float, float]], Field(min_length=3)]] | None,
        Field(exclude_if=lambda trous: not trous),
    ] = None
    # Rayon d'arrondi des angles en unités de grille (0 = angles vifs).
    rayon_angles: Annotated[float, Field(ge=0)] = 0.0


class GeometrieLigne(BaseModel):
    type: Literal["ligne"]
    points: Annotated[list[tuple[float, float]], Field(min_length=2)]
    # Mode d'édition (spec 3.1) : les points restent les points de contrôle ;
    # en mode courbe, tout calcul passe par un échantillonnage en polyligne dense.
    mode: Literal["angulaire", "courbe"] = "angulaire"


Geometrie = Annotated[
    Union[GeometriePoint, GeometrieCercle, GeometrieEllipse, GeometriePolygone, GeometrieLigne],
    Field(discriminator="type"),
]
