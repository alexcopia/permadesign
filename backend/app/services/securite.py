"""Primitives d'authentification : hachage de mot de passe (bcrypt) et jetons JWT.

Isolé derrière ces fonctions pour que la bascule vers OIDC ne touche que la
vérification du jeton (`decoder_token`) et l'émission (`creer_token`)."""

from datetime import datetime, timedelta, timezone
from typing import NamedTuple

import bcrypt
import jwt

from ..config import JWT_ALGO, SECRET_KEY, TOKEN_TTL_JOURS

# bcrypt tronque au-delà de 72 octets ; on tronque explicitement pour un
# comportement déterministe.
_MAX = 72


def hacher(mot_de_passe: str) -> str:
    return bcrypt.hashpw(mot_de_passe.encode()[:_MAX], bcrypt.gensalt()).decode()


def verifier(mot_de_passe: str, empreinte: str) -> bool:
    try:
        return bcrypt.checkpw(mot_de_passe.encode()[:_MAX], empreinte.encode())
    except ValueError:
        return False


# Empreinte d'un mot de passe inexistant : vérifiée quand le compte n'existe pas,
# pour que le temps de réponse ne révèle pas quels emails ont un compte.
_EMPREINTE_FACTICE = hacher("compte inexistant")


def verifier_sans_compte(mot_de_passe: str) -> None:
    verifier(mot_de_passe, _EMPREINTE_FACTICE)


class Jeton(NamedTuple):
    user_id: int
    version: int  # User.version_jeton à l'émission


def creer_token(user_id: int, version: int) -> str:
    expiration = datetime.now(timezone.utc) + timedelta(days=TOKEN_TTL_JOURS)
    charge = {"sub": str(user_id), "ver": version, "exp": expiration}
    return jwt.encode(charge, SECRET_KEY, algorithm=JWT_ALGO)


def decoder_token(token: str) -> Jeton | None:
    try:
        charge = jwt.decode(token, SECRET_KEY, algorithms=[JWT_ALGO])
        # Jetons émis avant l'ajout de la version : version initiale.
        return Jeton(int(charge["sub"]), int(charge.get("ver", 0)))
    except (jwt.PyJWTError, KeyError, TypeError, ValueError):
        return None
