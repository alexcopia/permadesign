from pydantic import BaseModel


class PointDeControleOut(BaseModel):
    """Snapshot JSON canonique committé en git (spec 10.1)."""

    fichier: str
    commit: str
    message: str
    # False quand l'état est identique au dernier point de contrôle : aucun
    # nouveau commit n'a été créé (le `commit` renvoyé est le précédent HEAD).
    cree: bool = True


class ExportErpOut(BaseModel):
    """Résultat d'un export vers l'ERP mock : trois listes (spec 10.3)."""

    creations: list[int]
    mises_a_jour: list[int]
    archivages: list[str]  # references_externes archivées
    references_attribuees: dict[str, str]  # element_id -> reference_externe
    point_de_controle: PointDeControleOut
