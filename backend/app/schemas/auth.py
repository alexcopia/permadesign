from pydantic import BaseModel, ConfigDict, EmailStr, Field

from ..config import LONGUEUR_MIN_MOT_DE_PASSE


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    nom: str
    parametres: dict
    # Peut exporter vers l'ERP (non modifiable par le compte lui-même).
    est_designer: bool


class RegisterRequest(BaseModel):
    email: EmailStr
    mot_de_passe: str = Field(min_length=LONGUEUR_MIN_MOT_DE_PASSE)
    nom: str = Field(min_length=1)


class LoginRequest(BaseModel):
    email: EmailStr
    mot_de_passe: str


class TokenOut(BaseModel):
    token: str
    user: UserOut


class ProfilUpdate(BaseModel):
    # L'email n'est volontairement pas modifiable par l'utilisateur (identifiant
    # de compte ; évoluera avec l'intégration OIDC).
    nom: str | None = Field(default=None, min_length=1)
    parametres: dict | None = None


class MotDePasseUpdate(BaseModel):
    ancien: str
    nouveau: str = Field(min_length=LONGUEUR_MIN_MOT_DE_PASSE)
