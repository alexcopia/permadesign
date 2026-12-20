from pydantic import BaseModel


class ClimatOut(BaseModel):
    """Zone climatique d'un terrain (valeurs indicatives, normales annuelles)."""

    zone: str  # ex. « Océanique altéré »
    code_koppen: str  # classification de Köppen-Geiger (Cfb, Csa…)
    rusticite_usda: str  # zone de rusticité USDA (ex. « 8b »)
    temperature_moyenne_c: float
    precipitations_mm: float
    jours_de_gel: int
    altitude_m: float | None  # altitude retenue (moyenne du relief importé)
    source: str  # fournisseur (« estimation » pour le mock)
