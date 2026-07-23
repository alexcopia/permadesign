import os

# Secret de signature JWT. Défaut de développement ; à surcharger par l'env en
# production (et remplacé par OIDC à terme).
SECRET_KEY = os.environ.get("PERMADESIGN_SECRET", "dev-secret-permadesign-change-me")
JWT_ALGO = "HS256"
TOKEN_TTL_JOURS = 7

# Durée de vie d'un battement de verrou d'édition : au-delà, le verrou est
# considéré périmé (onglet fermé sans libération) et peut être repris.
VERROU_TTL_S = 30
