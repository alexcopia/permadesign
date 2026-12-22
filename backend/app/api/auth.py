from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..db import SESSION
from ..dependencies import get_current_user
from ..models import User
from ..schemas.auth import (
    LoginRequest,
    MotDePasseUpdate,
    ProfilUpdate,
    RegisterRequest,
    TokenOut,
    UserOut,
)
from ..services import securite, utilisateurs
from ..services.limitation import limiteur_connexion

router = APIRouter(prefix="/auth", tags=["auth"])


def _session_ouverte(user: User) -> dict:
    return {"token": securite.creer_token(user.id, user.version_jeton), "user": user}


@router.post("/register", response_model=TokenOut, status_code=201)
def register(data: RegisterRequest, session: Session = SESSION):
    user = utilisateurs.creer(session, data)
    return _session_ouverte(user)


@router.post("/login", response_model=TokenOut)
def login(data: LoginRequest, request: Request, session: Session = SESSION):
    adresse = request.client.host if request.client else "inconnue"
    limiteur_connexion.tenter(adresse, data.email)  # 429 au-delà de la limite
    user = utilisateurs.authentifier(session, data.email, data.mot_de_passe)
    if user is None:
        raise HTTPException(status_code=401, detail="Email ou mot de passe incorrect")
    limiteur_connexion.reussir(adresse, data.email)
    return _session_ouverte(user)


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user


@router.put("/me", response_model=UserOut)
def mettre_a_jour_profil(
    data: ProfilUpdate,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
):
    return utilisateurs.mettre_a_jour(session, user, data)


@router.put("/me/mot-de-passe", response_model=TokenOut)
def changer_mot_de_passe(
    data: MotDePasseUpdate,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
):
    """Révoque tous les jetons du compte ; celui renvoyé remplace le jeton courant."""
    utilisateurs.changer_mot_de_passe(session, user, data.ancien, data.nouveau)
    return _session_ouverte(user)
