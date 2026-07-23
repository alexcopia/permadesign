from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..db import get_session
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

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=TokenOut, status_code=201)
def register(data: RegisterRequest, session: Session = Depends(get_session)):
    user = utilisateurs.creer(session, data)
    return {"token": securite.creer_token(user.id), "user": user}


@router.post("/login", response_model=TokenOut)
def login(data: LoginRequest, session: Session = Depends(get_session)):
    user = utilisateurs.authentifier(session, data.email, data.mot_de_passe)
    if user is None:
        raise HTTPException(status_code=401, detail="Email ou mot de passe incorrect")
    return {"token": securite.creer_token(user.id), "user": user}


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user


@router.put("/me", response_model=UserOut)
def mettre_a_jour_profil(
    data: ProfilUpdate,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    return utilisateurs.mettre_a_jour(session, user, data)


@router.put("/me/mot-de-passe", status_code=204)
def changer_mot_de_passe(
    data: MotDePasseUpdate,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    utilisateurs.changer_mot_de_passe(session, user, data.ancien, data.nouveau)
