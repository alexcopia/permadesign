from datetime import datetime, timezone

from pydantic import BaseModel, ConfigDict, Field, field_validator


class CommentaireCreate(BaseModel):
    element_id: int | None = None
    texte: str = Field(min_length=1, max_length=4000)
    # Réponse à un commentaire (rattachée à l'origine de son fil ; l'élément
    # visé est celui du fil).
    parent_id: int | None = None


class CommentaireUpdate(BaseModel):
    traite: bool


class LectureCommentaires(BaseModel):
    ids: list[int]


class CommentaireOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    scenario_id: int
    element_id: int | None
    texte: str
    auteur_id: int
    auteur_nom: str
    cree_le: datetime
    traite: bool
    parent_id: int | None = None
    # Lu par l'utilisateur courant (toujours vrai pour son auteur).
    lu: bool = False

    @field_validator("cree_le")
    @classmethod
    def _en_utc(cls, v: datetime) -> datetime:
        # SQLite ne garde pas le fuseau : les dates sont enregistrées en UTC.
        return v.replace(tzinfo=timezone.utc) if v.tzinfo is None else v
