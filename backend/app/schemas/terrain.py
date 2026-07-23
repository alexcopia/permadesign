from pydantic import BaseModel, ConfigDict, Field, model_validator


class TerrainCreate(BaseModel):
    nom: str = Field(min_length=1)
    # Mode point : ancrage GPS direct. Mode parcelle : polygone GPS tracé sur la
    # carte, converti en contour de grille côté serveur. Au moins l'un des deux.
    ancrage_lat: float | None = Field(default=None, ge=-90, le=90)
    ancrage_lon: float | None = Field(default=None, ge=-180, le=180)
    contour_gps: list[tuple[float, float]] | None = None  # [[lat, lon], ...], min 3

    @model_validator(mode="after")
    def _valider_source(self):
        if self.contour_gps is not None:
            if len(self.contour_gps) < 3:
                raise ValueError("Le contour de parcelle doit comporter au moins 3 points")
            for lat, lon in self.contour_gps:
                if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                    raise ValueError("Coordonnées de contour hors bornes")
        elif self.ancrage_lat is None or self.ancrage_lon is None:
            raise ValueError("Fournir un contour de parcelle ou un point d'ancrage GPS")
        return self


class TerrainUpdate(BaseModel):
    nom: str | None = None
    taille_cellule_m: float | None = Field(default=None, gt=0)
    rotation_deg: float | None = None


class TerrainOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    nom: str
    ancrage_lat: float
    ancrage_lon: float
    taille_cellule_m: float
    rotation_deg: float
    contour: list[tuple[float, float]] | None
    owner_id: int | None
