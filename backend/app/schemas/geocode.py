from pydantic import BaseModel


class ResultatGeocodage(BaseModel):
    nom: str
    lat: float
    lon: float
