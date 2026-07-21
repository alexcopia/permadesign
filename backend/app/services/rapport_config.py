"""Chargement du paramétrage éditable du rapport (rapport_config.yaml)."""

from pathlib import Path

import yaml

from ..schemas.rapport import RapportConfigOut

_CHEMIN = Path(__file__).resolve().parents[2] / "rapport_config.yaml"


def _nettoyer(valeur: object) -> str:
    return str(valeur).strip() if valeur is not None else ""


def charger() -> RapportConfigOut:
    try:
        with _CHEMIN.open(encoding="utf-8") as fichier:
            data = yaml.safe_load(fichier) or {}
    except (FileNotFoundError, yaml.YAMLError):
        return RapportConfigOut()
    perspectives = data.get("perspectives") or {}
    return RapportConfigOut(
        entete=_nettoyer(data.get("entete")),
        pied_de_page=_nettoyer(data.get("pied_de_page")),
        objet=_nettoyer(data.get("objet")),
        objectif=_nettoyer(data.get("objectif")),
        methode=_nettoyer(data.get("methode")),
        perspectives={str(k): _nettoyer(v) for k, v in perspectives.items()},
    )
