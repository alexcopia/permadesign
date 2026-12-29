"""Droit de designer : exporter vers l'ERP au nom du compte de même adresse.

    python -m app.designers                        # liste
    python -m app.designers adresse@exemple.fr     # accorde
    python -m app.designers adresse@exemple.fr --retirer

À n'accorder qu'à un compte dont on connaît la personne : l'inscription est ouverte et
personne ne vérifie les adresses. En attendant les rôles des comptes communs."""

import argparse
import sys

from sqlalchemy import select

from .db import SessionLocal
from .models import User
from .services.utilisateurs import obtenir_par_email


def main() -> None:
    options = argparse.ArgumentParser(prog="python -m app.designers", description="Droit de designer")
    options.add_argument("adresse", nargs="?")
    options.add_argument("--retirer", action="store_true")
    choix = options.parse_args()
    with SessionLocal() as session:
        if choix.adresse:
            user = obtenir_par_email(session, choix.adresse.strip())
            if user is None:
                sys.exit(f"Aucun compte PermaDesign à l'adresse {choix.adresse} : créez-le d'abord.")
            user.est_designer = not choix.retirer
            session.commit()
        designers = session.scalars(select(User.email).where(User.est_designer).order_by(User.email)).all()
    print("Designers :", ", ".join(designers) or "aucun")


if __name__ == "__main__":
    main()
