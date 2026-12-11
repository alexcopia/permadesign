from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class JetonIntegrationCreate(BaseModel):
    nom: str = Field(min_length=1, max_length=80)  # ex. « PermaGuild — suivi des guildes »


class JetonIntegrationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    nom: str
    prefixe: str
    cree_le: datetime
    dernier_usage_le: datetime | None


class JetonIntegrationCree(JetonIntegrationOut):
    # Jeton en clair : renvoyé une seule fois, à la création.
    jeton: str
