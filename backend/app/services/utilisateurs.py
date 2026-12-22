from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import User
from ..schemas.auth import ProfilUpdate, RegisterRequest
from . import securite
from .erreurs import ValidationMetierError


def obtenir_par_email(session: Session, email: str) -> User | None:
    return session.scalars(select(User).where(User.email == email.lower())).first()


def creer(session: Session, data: RegisterRequest) -> User:
    if obtenir_par_email(session, data.email):
        raise ValidationMetierError("Un compte existe déjà avec cet email")
    user = User(
        email=data.email.lower(),
        mot_de_passe_hash=securite.hacher(data.mot_de_passe),
        nom=data.nom,
        parametres={},
    )
    session.add(user)
    session.flush()
    return user


def authentifier(session: Session, email: str, mot_de_passe: str) -> User | None:
    user = obtenir_par_email(session, email)
    if user is None:
        securite.verifier_sans_compte(mot_de_passe)
        return None
    return user if securite.verifier(mot_de_passe, user.mot_de_passe_hash) else None


def mettre_a_jour(session: Session, user: User, data: ProfilUpdate) -> User:
    # L'email n'est pas modifiable par l'utilisateur : le champ n'est pas exposé
    # dans ProfilUpdate, mais on ne touche de toute façon jamais `user.email` ici.
    champs = data.model_dump(exclude_unset=True)
    if champs.get("nom"):
        user.nom = champs["nom"]
    if champs.get("parametres") is not None:
        user.parametres = {**(user.parametres or {}), **champs["parametres"]}
    session.flush()
    return user


def changer_mot_de_passe(session: Session, user: User, ancien: str, nouveau: str) -> None:
    """Change le mot de passe et révoque tous les jetons déjà émis."""
    if not securite.verifier(ancien, user.mot_de_passe_hash):
        raise ValidationMetierError("Mot de passe actuel incorrect")
    user.mot_de_passe_hash = securite.hacher(nouveau)
    user.version_jeton += 1
    session.flush()
