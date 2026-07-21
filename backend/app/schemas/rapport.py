from typing import Literal

from pydantic import BaseModel, Field


class BlocRapport(BaseModel):
    """Bloc d'un arbre de document générique, rendu en ODT.

    Le frontend compose l'arbre (titres, paragraphes, listes, images, sauts de
    page) ; le backend se contente de le convertir en ODT. `type` discrimine :
    - titre       : un intertitre de niveau `niveau` (1..3)
    - paragraphe  : un paragraphe de texte
    - liste       : une liste à puces (`items`)
    - image       : une image PNG (`data`, base64 ou data URL), légende optionnelle
    - saut_page   : une rupture de page
    - sommaire    : une vraie table des matières (champ ODT, cliquable, paginée)
    """

    type: Literal["titre", "paragraphe", "liste", "image", "saut_page", "sommaire"]
    niveau: int = 1
    # Sur un titre : force le début de la section sur une nouvelle page.
    saut_avant: bool = False
    texte: str | None = None
    items: list[str] | None = None
    data: str | None = None
    legende: str | None = None
    largeur_cm: float = 16.0


class RapportOdt(BaseModel):
    titre: str
    nom_fichier: str = "rapport"
    entete: str | None = None
    pied_de_page: str | None = None
    blocs: list[BlocRapport] = Field(default_factory=list)


class RapportConfigOut(BaseModel):
    """Paramétrage éditable du rapport (rapport_config.yaml)."""

    entete: str = ""
    pied_de_page: str = ""
    objet: str = ""
    objectif: str = ""
    methode: str = ""
    perspectives: dict[str, str] = Field(default_factory=dict)
