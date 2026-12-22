import logging
import os
from collections.abc import Mapping

# Environnement d'exécution : « dev » (défaut) ou « production ».
ENVIRONNEMENT = os.environ.get("PERMADESIGN_ENV", "dev")

# Secret de signature JWT (remplacé par OIDC à terme). Obligatoire en
# production : un défaut connu permettrait de forger des jetons. En dev, on
# tolère un secret par défaut avec un avertissement.
SECRET_DEV = "dev-secret-permadesign-change-me"
LONGUEUR_MIN_SECRET = 32


def charger_secret(env: Mapping[str, str] = os.environ) -> str:
    secret = env.get("PERMADESIGN_SECRET")
    if env.get("PERMADESIGN_ENV", "dev") == "production":
        if not secret or secret == SECRET_DEV or len(secret) < LONGUEUR_MIN_SECRET:
            raise RuntimeError(
                "PERMADESIGN_SECRET doit être défini en production "
                f"(au moins {LONGUEUR_MIN_SECRET} caractères, différent du défaut de dev)."
            )
        return secret
    if not secret:
        logging.getLogger(__name__).warning(
            "PERMADESIGN_SECRET absent : secret de développement utilisé."
        )
        return SECRET_DEV
    return secret


SECRET_KEY = charger_secret()
JWT_ALGO = "HS256"
TOKEN_TTL_JOURS = 7
# Exigée à l'inscription et au changement (les comptes existants restent valables).
LONGUEUR_MIN_MOT_DE_PASSE = 10

# Tentatives de connexion permises par fenêtre glissante : par couple (adresse,
# email), puis par adresse seule (essai d'un même mot de passe sur N comptes).
CONNEXION_FENETRE_S = 15 * 60
CONNEXION_MAX_PAR_COMPTE = 10
CONNEXION_MAX_PAR_ADRESSE = 50

# Durée de vie d'un battement de verrou d'édition : au-delà, le verrou est
# considéré périmé (onglet fermé sans libération) et peut être repris.
VERROU_TTL_S = 30
