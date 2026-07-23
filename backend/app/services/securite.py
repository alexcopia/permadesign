"""Primitives d'authentification : hachage de mot de passe (bcrypt) et jetons JWT.

Isolé derrière ces fonctions pour que la bascule vers OIDC ne touche que la
vérification du jeton (`decoder_token`) et l'émission (`creer_token`)."""

from datetime import datetime, timedelta, timezone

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


def creer_token(user_id: int) -> str:
    expiration = datetime.now(timezone.utc) + timedelta(days=TOKEN_TTL_JOURS)
    return jwt.encode({"sub": str(user_id), "exp": expiration}, SECRET_KEY, algorithm=JWT_ALGO)


def decoder_token(token: str) -> int | None:
    try:
        charge = jwt.decode(token, SECRET_KEY, algorithms=[JWT_ALGO])
        return int(charge["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        return None
