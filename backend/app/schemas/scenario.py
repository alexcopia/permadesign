from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from .annotation import AnnotationOut
from .element import ElementOut
from .flux import FluxOut
from .perspective import PerspectiveOut


class ScenarioCreate(BaseModel):
    nom: str = Field(min_length=1)
    description: str | None = None
    # Scénario de départ : instantané immuable pris d'office puis copié. Omis :
    # scénario initial (terrain vide).
    depuis_scenario_id: int | None = None


class ScenarioUpdate(BaseModel):
    nom: str | None = Field(default=None, min_length=1)
    description: str | None = None


class VersionResumeOut(BaseModel):
    """Version d'origine d'un scénario dérivé."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    scenario_id: int
    version: str
    nom: str


class VersionCreate(BaseModel):
    nom: str = Field(min_length=1)
    # Proposé (1.0, 1.1…) s'il est omis.
    version: str | None = None
    description: str | None = None


class LivraisonOut(BaseModel):
    """Livraison d'une version à l'ERP (spec 10.3) ; habitat et indice fournis par
    l'ERP."""

    id: int
    livrable_id: str | None
    habitat_id: str | None
    habitat_libelle: str
    indice: str | None
    livre_le: datetime
    auteur: str | None = None


class VersionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    scenario_id: int
    version: str
    nom: str
    description: str | None
    origine: str  # manuelle | derivation | livraison | export_erp (ancien)
    cree_le: datetime
    auteur: str | None = None
    livraisons: list[LivraisonOut] = []


class VersionDetailOut(VersionOut):
    contenu: dict


class PropositionVersionOut(BaseModel):
    version: str
    # Dernière version si l'état n'a pas changé depuis (nouvelle version inutile).
    inchangee_depuis: str | None


class EditeurActif(BaseModel):
    id: int
    nom: str


class ScenarioOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    terrain_id: int
    nom: str
    modele_evaluation: str | None
    version_evaluation: str | None
    owner_id: int | None
    visibilite: str
    # Scénario de référence du terrain : repère de travail (tous sont livrables).
    est_reference: bool = False
    description: str | None = None
    version_origine: VersionResumeOut | None = None
    derniere_version: str | None = None


class ScenarioDetailOut(ScenarioOut):
    # Éléments du scénario + éléments préexistants (CMP) hérités du Terrain (spec 9).
    elements: list[ElementOut]
    flux: list[FluxOut]
    perspectives: list[PerspectiveOut]
    annotations: list[AnnotationOut]
    nb_signalements_en_attente: int
    # Habilitation courante pour l'utilisateur connecté.
    mon_role: str  # owner | editor | viewer
    proprietaire: str | None
    editeur_actif: EditeurActif | None
    je_suis_editeur: bool
    # Version consultée (lecture seule d'un instantané) ; null = état actuel.
    version_consultee: "VersionOut | None" = None


class DupliquerRequest(BaseModel):
    nom: str = Field(min_length=1)


class VisibiliteUpdate(BaseModel):
    visibilite: str = Field(pattern="^(prive|public)$")


class PartageIn(BaseModel):
    email: str
    role: str = Field(pattern="^(viewer|editor)$")


class PartageOut(BaseModel):
    user_id: int
    email: str
    nom: str
    role: str


class VerrouOut(BaseModel):
    editeur_actif: EditeurActif | None
    je_suis_editeur: bool
    # Dernière mise à jour externe appliquée (ex. synchronisation PermaGuild) :
    # les clients la détectent pour se rafraîchir.
    maj_externe_le: datetime | None = None
    maj_externe_resume: str | None = None


class VerrouActionOut(VerrouOut):
    # `accorde` pour l'acquisition, `detenu` pour le battement.
    accorde: bool | None = None
    detenu: bool | None = None


ScenarioDetailOut.model_rebuild()


class HabitatOut(BaseModel):
    """Habitat de l'ERP où le designer peut exporter."""

    id: str
    libelle: str


class LivraisonCreate(BaseModel):
    habitat_id: str
    # Image du plan, dessinée par le navigateur : l'ERP la montre au client.
    image: str | None = Field(default=None, max_length=15_000_000, pattern="^data:image/png;base64,")
    # Version à livrer ; absente : l'état actuel (sa dernière version s'il n'a
    # pas changé depuis, sinon une nouvelle version prise d'office).
    version_id: int | None = None


class LivraisonResultatOut(BaseModel):
    livraison: LivraisonOut
    version: VersionOut
    version_creee: bool
    references_attribuees: dict[str, str]  # element_id -> reference_externe
    # Guildes dessinées sans guilde choisie : l'ERP n'a rien pu implanter.
    guildes_sans_modele: int


class RessourceLieeOut(BaseModel):
    """Ressource que l'ERP rattache à un objet (spec 10.5), résumé en cache."""

    model_config = ConfigDict(from_attributes=True)

    ressource_id: str
    nature: str
    libelle: str
    application: str
    lien: str | None
    etat: str | None
    synchronise_le: datetime


class RessourcesScenarioOut(BaseModel):
    # False : ERP injoignable, résumé issu du cache (daté).
    disponible: bool
    synchronise_le: datetime | None
    par_reference: dict[str, list[RessourceLieeOut]]


class DetailRessourceOut(BaseModel):
    """Détail demandé à l'ERP (jamais stocké)."""

    id: str
    nature: str
    libelle: str
    application: str
    lien: str | None
    etat: str | None
    details: list[dict[str, str]]
