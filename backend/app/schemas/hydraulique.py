from typing import Literal

from pydantic import BaseModel


class SaisonOut(BaseModel):
    mm_par_mois: float
    mois: str  # les trois mois retenus


class FormuleOut(BaseModel):
    nom: str
    minutes: float


class HypothesesOut(BaseModel):
    """Valeurs retenues ; `estimees` : celles que personne n'a saisies."""

    occupation: str  # estimée : couverture la plus étendue du bassin
    type_sol: str  # estimé : le plus étendu du bassin
    infiltration_mm_h: float  # sous la baissière
    region_pluie: str
    montana_a10: float
    montana_b10: float
    montana_a100: float
    montana_b100: float
    duree_pluie_min: float
    formule_tc: str
    estimees: list[str]


class CouvertureOut(BaseModel):
    """Part du bassin sous une couverture du sol, et son ruissellement décennal."""

    couverture: str
    part: float
    coefficient: float
    supposee: bool  # hors de toute zone permacole renseignée


class SolOut(BaseModel):
    """Part du bassin sur un type de sol."""

    sol: str
    part: float
    general: bool  # hors des zones de sol : celui de la fiche du terrain


class DebitOut(BaseModel):
    pluie: Literal["seche", "humide", "decennale", "centennale"]
    intensite_mm_h: float
    coefficient: float
    debit_l_s: float


class VolumeOut(BaseModel):
    """Bilan d'une averse, en m³."""

    retour_ans: int
    pluie_mm: float
    ruissele_m3: float
    recu_m3: float  # trop-plein des baissières en amont
    infiltre_m3: float
    excedent_m3: float  # part au trop-plein


class HydrauliqueBaissiereOut(BaseModel):
    element_id: int
    surface_alimentation_m2: float
    origine_surface: Literal["relief", "saisie", "espacement"]
    bassin_tronque: bool
    hors_domaine: bool  # trop grand pour la méthode rationnelle : débits surestimés
    pente_pct: float
    chemin_m: float
    temps_concentration_min: float
    raison_formule: str | None  # si elle est choisie d'office
    formules: list[FormuleOut]
    hypotheses: HypothesesOut
    couvertures: list[CouvertureOut]
    sols: list[SolOut]
    debits: list[DebitOut]
    volumes: list[VolumeOut]
    capacite_m3: float
    vidange_h: float | None  # None : ne s'infiltre pas
    profondeur_decennale_m: float | None  # qu'il faudrait pour tout retenir
    vers_id: int | None  # baissière qui reçoit le trop-plein
    debit_trop_plein_l_s: float
    largeur_trop_plein_conseillee_m: float
    largeur_trop_plein_m: float


class HydrauliqueOut(BaseModel):
    """Dimensionnement des baissières d'un scénario (estimations)."""

    relief: bool
    precipitations_mm: float
    saison_seche: SaisonOut
    saison_humide: SaisonOut
    baissieres: list[HydrauliqueBaissiereOut]
