from typing import Literal

from pydantic import BaseModel, Field

from .element import ElementOut, PrimitiveGeometrique


ModeImport = Literal["esquisse", "releve_terrain"]


class ImportElementIn(BaseModel):
    """Un élément à importer. `coords` = liste de points : [lat, lon] (altitude
    facultative : [lat, lon, alt]) si le système est 'gps', [x, y] (grille)
    sinon. 1 point = point ; ≥3 = polygone ; 2 = ligne (sauf si `primitive` est
    fournie). `type` = slug de catalogue (défaut : element_libre) ; s'il est
    incompatible avec la primitive, l'élément est importé en élément libre avec
    un avertissement.

    `id_source` : identifiant de l'objet dans le système source (ex. guilde
    implantée PermaGuild, n° de point d'un relevé). Avec `ImportRequest.source`,
    il rend l'import idempotent : un réimport met à jour l'élément lié."""

    type: str | None = None
    nom: str | None = None
    attributs: dict = Field(default_factory=dict)
    primitive: PrimitiveGeometrique | None = None
    coords: list[tuple[float, float] | tuple[float, float, float]] = Field(default_factory=list)
    id_source: str | None = None
    # Identité dans l'écosystème ERP (« type_objet:id », spec 10.2) : liaison
    # idempotente prioritaire sur (source, id_source).
    reference_externe: str | None = None
    reference_produit: str | None = None


class ImportRequest(BaseModel):
    systeme: Literal["gps", "grille"] = "gps"
    elements: list[ImportElementIn] = Field(default_factory=list)
    # Système source (ex. « permaguild », nom du fichier de relevé) : avec les
    # `id_source` des éléments, rend l'import rejouable sans doublons.
    source: str | None = Field(default=None, max_length=80)
    # esquisse : crée / met à jour la géométrie de conception.
    # releve_terrain : position réelle → capture « vérifié terrain » de l'élément
    # lié (l'esquisse n'est jamais écrasée, spec 6.2) ; crée l'élément s'il n'existe pas.
    mode: ModeImport = "esquisse"
    # Nom de la perspective regroupant les éléments importés (ex. nom du
    # fichier). Avec une source, la perspective du même nom est réutilisée ;
    # sinon tronqué et dédoublonné côté serveur. None = pas de perspective.
    perspective_nom: str | None = None


class ImportResultat(BaseModel):
    crees: list[ElementOut] = Field(default_factory=list)
    # Éléments liés existants modifiés (géométrie, nom, attributs, ou nouveau relevé).
    mis_a_jour: list[ElementOut] = Field(default_factory=list)
    # Éléments liés déjà à jour (réimport sans changement).
    inchanges: int = 0
    # Relevés « vérifié terrain » ajoutés (mode releve_terrain).
    releves: int = 0
    avertissements: list[str] = Field(default_factory=list)
    # Nom de la perspective créée ou complétée, le cas échéant.
    perspective: str | None = None
