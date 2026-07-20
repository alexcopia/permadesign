from typing import Literal

from pydantic import BaseModel, ConfigDict, model_validator

Periode = Literal["jour", "semaine", "mois", "saison", "an"]


class TypeFluxOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    slug: str
    libelle: str
    unite_defaut: str | None


class FluxCreate(BaseModel):
    type_flux_id: str | None = None
    type_flux_libre: str | None = None
    source_id: int
    destination_id: int
    chemin_id: int | None = None
    quantite_valeur: float | None = None
    quantite_unite: str | None = None
    frequence_valeur: float | None = None
    frequence_periode: Periode | None = None
    temps_travail_valeur: float | None = None  # heures par période
    temps_travail_periode: Periode | None = None

    @model_validator(mode="after")
    def _type_renseigne(self):
        if not self.type_flux_id and not self.type_flux_libre:
            raise ValueError("type_flux_id ou type_flux_libre doit être renseigné")
        return self


class FluxUpdate(BaseModel):
    type_flux_id: str | None = None
    type_flux_libre: str | None = None
    chemin_id: int | None = None
    quantite_valeur: float | None = None
    quantite_unite: str | None = None
    frequence_valeur: float | None = None
    frequence_periode: Periode | None = None
    temps_travail_valeur: float | None = None
    temps_travail_periode: Periode | None = None
    visible: bool | None = None


class FluxRestore(BaseModel):
    id: int
    type_flux_id: str | None = None
    type_flux_libre: str | None = None
    source_id: int
    destination_id: int
    chemin_id: int | None = None
    quantite_valeur: float | None = None
    quantite_unite: str | None = None
    frequence_valeur: float | None = None
    frequence_periode: Periode | None = None
    temps_travail_valeur: float | None = None
    temps_travail_periode: Periode | None = None
    visible: bool = True


class FluxOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    scenario_id: int
    type_flux_id: str | None
    type_flux_libre: str | None
    source_id: int
    destination_id: int
    chemin_id: int | None
    quantite_valeur: float | None
    quantite_unite: str | None
    frequence_valeur: float | None
    frequence_periode: Periode | None
    temps_travail_valeur: float | None
    temps_travail_periode: Periode | None
    visible: bool
    # Toujours calculée, jamais saisie (spec 7.1) — unités de grille.
    distance: float | None = None
    distance_m: float | None = None
