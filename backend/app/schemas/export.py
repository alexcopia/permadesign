from pydantic import BaseModel

from .scenario import VersionOut


class ExportErpOut(BaseModel):
    """Résultat d'un export vers l'ERP mock : trois listes (spec 10.3), et la
    version qui enregistre l'état exporté (base du prochain export)."""

    creations: list[int]
    mises_a_jour: list[int]
    archivages: list[str]  # references_externes archivées
    references_attribuees: dict[str, str]  # element_id -> reference_externe
    version: VersionOut
    # False quand rien n'a changé depuis le dernier export (version réutilisée).
    version_creee: bool
