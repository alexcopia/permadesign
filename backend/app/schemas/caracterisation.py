from datetime import datetime, timezone

from pydantic import BaseModel, field_validator

# Le fournisseur n'a pas répondu : valeur provisoire, redemandée à la lecture suivante.
SOURCE_SECOURS = "estimation de secours"


class CaracterisationMeta(BaseModel):
    """Mise en cache d'une caractérisation sur le terrain (climat, pédologie ;
    spec 11.4) : « estimation » (fournisseur, réestimée si l'ancrage ou le
    relief change) ou « manuel » (saisie, jamais écrasée)."""

    source: str  # fournisseur (« estimation » pour les mocks) ou « saisie manuelle »
    origine: str = "estimation"
    maj_le: datetime | None = None

    @field_validator("maj_le")
    @classmethod
    def _en_utc(cls, v: datetime | None) -> datetime | None:
        # SQLite ne garde pas le fuseau : les dates sont enregistrées en UTC.
        return v.replace(tzinfo=timezone.utc) if v is not None and v.tzinfo is None else v
