"""Exporte le schéma OpenAPI vers openapi.json sans démarrer le serveur."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.main import app

OUT = Path(__file__).resolve().parent.parent / "openapi.json"
OUT.write_text(json.dumps(app.openapi(), indent=2, ensure_ascii=False))
print(f"Schéma OpenAPI écrit dans {OUT}")
