"""Lien de lecture confié à l'ERP à l'export : ouvre une version, et elle seule, sans
compte. Le client voit ainsi le design que son designer lui affiche.

Le jeton est placé après « # » : le navigateur ne l'envoie pas en demandant la page, il
n'apparaît donc dans aucun journal de serveur. Seule son empreinte est gardée ici."""

import hashlib
import secrets

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import LivraisonVersion, User, VersionScenario

PREFIXE = "pdl_"
# Ce que demande l'affichage d'une version ; tout le reste est refusé.
ROUTES = {
    "/scenarios/{scenario_id}/versions/{version_id}/scenario",
    "/terrains/{terrain_id}",
    "/terrains/{terrain_id}/mnt",
    "/terrains/{terrain_id}/mnt/altitudes",
    "/catalogue",
    "/types-flux",
}


def creer_jeton() -> str:
    return PREFIXE + secrets.token_urlsafe(32)


def empreinte(jeton: str) -> str:
    return hashlib.sha256(jeton.encode()).hexdigest()


def lien(version: VersionScenario, jeton: str) -> str:
    """Relatif : l'adresse de PermaDesign est réglée dans l'ERP."""
    return f"/scenarios/{version.scenario_id}/versions/{version.id}#acces={jeton}"


def version_ouverte(session: Session, jeton: str) -> VersionScenario | None:
    livraison = session.scalars(
        select(LivraisonVersion).where(LivraisonVersion.empreinte_acces == empreinte(jeton))
    ).first()
    return livraison.version if livraison else None


def autorise(version: VersionScenario, methode: str, route: str, parametres: dict) -> bool:
    attendus = {
        "scenario_id": version.scenario_id,
        "version_id": version.id,
        "terrain_id": version.scenario.terrain_id,
    }
    return (
        methode == "GET"
        and route in ROUTES
        and all(str(valeur) == str(attendus.get(cle)) for cle, valeur in parametres.items())
    )


def visiteur(version: VersionScenario) -> User:
    user = User(id=0, email="", nom="Visiteur", parametres={}, est_designer=False)
    user.scenario_ouvert = version.scenario_id
    return user
