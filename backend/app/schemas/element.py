from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from .flux import Periode
from .geometrie import Geometrie

PrimitiveGeometrique = Literal["point", "cercle", "ellipse", "polygone", "ligne"]
CategorieErp = Literal["GLD", "WRK", "CMP", "ELT", "GNR"]
StadeGeometrie = Literal["esquisse", "verifie_terrain"]
# #rrggbb, ou "" pour la retirer. Format strict : la valeur est insérée dans le
# SVG des textures côté client.
Couleur = Annotated[str, Field(pattern=r"^(#[0-9a-fA-F]{6})?$")]


class Connecteur(BaseModel):
    """Ressource qu'un lieu du territoire peut céder ou dont il a besoin (attribut
    `connecteurs`) : ce que les flux d'échanges relient."""

    model_config = ConfigDict(extra="forbid")

    ressource: str = Field(min_length=1, max_length=60)  # type de flux, ou intitulé libre
    sens: Literal["surplus", "besoin"]
    quantite: float | None = Field(default=None, ge=0)
    unite: str | None = Field(default=None, max_length=20)
    periode: Periode = "an"


class ElementCreate(BaseModel):
    type_catalogue: str
    primitive_geometrique: PrimitiveGeometrique
    geometrie: Geometrie
    nom: str | None = None
    description: str | None = None
    attributs: dict = Field(default_factory=dict)
    categorie_erp: CategorieErp | None = None  # défaut suggéré par le type si absent
    parent_id: int | None = None


class ElementUpdate(BaseModel):
    # Changement de type de catalogue (reclassement) : la primitive doit rester
    # compatible ; les attributs sont réinitialisés (schéma différent).
    type_catalogue: str | None = None
    geometrie: Geometrie | None = None
    nom: str | None = None
    description: str | None = None
    attributs: dict | None = None
    categorie_erp: CategorieErp | None = None
    visible: bool | None = None
    parent_id: int | None = None
    zone_permacole_id: int | None = None
    reference_produit: str | None = None
    references_competences: list[str] | None = None
    # Apparence (surfaces) : "" ou null pour retirer la couleur/texture.
    couleur: Couleur | None = None
    texture: str | None = None
    texture_secondaire: str | None = None
    couleur_secondaire: Couleur | None = None


class GeometrieSnapshotOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    stade: StadeGeometrie
    geometrie: Geometrie
    source: str
    coords_gps: list[list[float]] | None = None
    timestamp: datetime


class RendementSnapshotOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    valeur: float
    unite: str
    methode: Literal["manuel", "api"]
    parametres_utilises: dict
    projet_id_reference: str | None
    timestamp: datetime


class ModeleTerrainResume(BaseModel):
    """Volumes d'un ouvrage modelant le terrain (m³ en place, compactés)."""

    deblai_m3: float
    remblai_m3: float
    # Cote de plateforme retenue (terrassement : saisie ou d'équilibre).
    cote_cible_m: float | None = None


class ProvenanceOut(BaseModel):
    """Carte d'où vient un élément montré ici en lecture seule."""

    terrain_id: int
    code: str
    nom: str
    echelle: Literal["terrain", "territoire"]
    scenario_id: int | None
    element_id: int


class ElementOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int  # négatif : élément d'une autre carte (`provenance`)
    scenario_id: int | None
    terrain_id: int | None
    type_catalogue: str
    categorie_erp: CategorieErp
    primitive_geometrique: PrimitiveGeometrique
    geometrie: Geometrie
    attributs: dict
    nom: str | None
    description: str | None
    parent_id: int | None
    visible: bool
    zone_permacole_id: int | None
    zones_fonctionnelles_ids: list[int]
    reference_externe: str | None
    reference_produit: str | None
    references_competences: list[str]
    # Élément source (autre scénario) dont celui-ci est une variante, pour le
    # diff du rapport ODT ; None si créé de novo.
    origine_id: int | None = None
    # Liaison à l'objet du système source (import idempotent, ex. guilde
    # implantée PermaGuild) et dernières coordonnées GPS brutes importées.
    source_externe: str | None = None
    id_source_externe: str | None = None
    coords_gps_source: list[list[float]] | None = None
    # Modelé du terrain dû à l'ouvrage (volumes en place), si c'en est un.
    modele_terrain: ModeleTerrainResume | None = None
    # Apparence des formes surfaciques.
    couleur: str | None = None
    texture: str | None = None
    texture_secondaire: str | None = None
    couleur_secondaire: str | None = None
    # Dernière capture terrain, pour la bascule esquisse/vérifié terrain (spec 12.5).
    derniere_capture: GeometrieSnapshotOut | None = None
    dernier_rendement: RendementSnapshotOut | None = None
    # Élément d'un territoire vu depuis un terrain, ou l'inverse (services/territoires.py).
    provenance: ProvenanceOut | None = None


class GenerationBaissieresOut(BaseModel):
    """Baissières d'une zone retracées : de quoi annuler, et réglages retenus."""

    creees: list[int]
    supprimees: list[int]
    attributs: dict  # réglages de la zone (dénivelé ou espacement retenu)
    suit_le_relief: bool


class CaptureTerrainCreate(BaseModel):
    geometrie: Geometrie
    source: str = "permaguild"


class EcartOut(BaseModel):
    """Écart entre l'esquisse courante et la dernière capture terrain (spec 6.2)."""

    primitive: PrimitiveGeometrique
    deplacement: float | None = None  # unités de grille
    deplacement_m: float | None = None
    variation_aire: float | None = None  # unités²
    taux_recouvrement: float | None = None  # 0..1, polygone uniquement
    variation_longueur: float | None = None  # ligne uniquement


class RegrouperRequest(BaseModel):
    """Regroupement a posteriori d'éléments en nœud ELT (spec 8, 12.2)."""

    element_ids: list[int] = Field(min_length=2)
    nom: str | None = None


class RendementEstimation(BaseModel):
    """Paramètres explicites d'une estimation ; le module mock déduit le reste (spec 11.4)."""

    pratique_culturale: str | None = None
    plante_ou_guilde: str | None = None
    surface_m2: float | None = None
    projet_id_reference: str | None = None


class RendementManuel(BaseModel):
    valeur: float
    unite: str = "kg/an"
