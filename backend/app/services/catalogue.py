"""Catalogue de types en base (extensible en back-office, pas dans l'UI — spec 12.13)."""

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import CategorieMenu, TypeCatalogue
from ..schemas.element import Connecteur
from .erreurs import IntrouvableError, ValidationMetierError


def lister_catalogue(session: Session) -> tuple[list[CategorieMenu], list[TypeCatalogue]]:
    categories = list(session.scalars(select(CategorieMenu).order_by(CategorieMenu.ordre)))
    types = list(session.scalars(select(TypeCatalogue).order_by(TypeCatalogue.slug)))
    return categories, types


def obtenir_type(session: Session, slug: str) -> TypeCatalogue:
    type_catalogue = session.get(TypeCatalogue, slug)
    if type_catalogue is None:
        raise IntrouvableError(f"Type de catalogue '{slug}' introuvable")
    return type_catalogue


def valider_primitive(type_catalogue: TypeCatalogue, primitive: str, geometrie_type: str) -> None:
    if primitive not in type_catalogue.primitives:
        raise ValidationMetierError(
            f"Le type '{type_catalogue.slug}' n'autorise pas la primitive '{primitive}' "
            f"(autorisées : {sorted(type_catalogue.primitives)})"
        )
    if geometrie_type != primitive:
        raise ValidationMetierError(
            f"La géométrie de type '{geometrie_type}' ne correspond pas "
            f"à la primitive déclarée '{primitive}'"
        )


def valider_attributs(type_catalogue: TypeCatalogue, attributs: dict) -> dict:
    """Valide et normalise les attributs contre le schéma du type (spec 5.1).

    Rejette les valeurs de type incorrect ou hors énumération. Pour un champ
    `nombre`, applique la normalisation déclarée dans le schéma sans jamais
    échouer sur ces bornes : arrondi à `decimales` chiffres puis bornage à
    [`min`, `max`] (ex. numéro de zone permacole ∈ [0, 6], 2 décimales).
    Retourne le dictionnaire d'attributs normalisé.
    """
    schema = {champ["cle"]: champ for champ in type_catalogue.schema_attributs}
    normalises = dict(attributs)
    for cle, valeur in attributs.items():
        champ = schema.get(cle)
        if champ is None:
            raise ValidationMetierError(
                f"Attribut '{cle}' inconnu pour le type '{type_catalogue.slug}'"
            )
        if valeur is None:
            continue
        type_champ = champ["type"]
        if type_champ == "nombre":
            # bool est une sous-classe d'int : on l'exclut explicitement.
            if isinstance(valeur, bool) or not isinstance(valeur, (int, float)):
                raise ValidationMetierError(f"Attribut '{cle}' : nombre attendu")
            normalises[cle] = normaliser_nombre(valeur, champ)
        if type_champ == "booleen" and not isinstance(valeur, bool):
            raise ValidationMetierError(f"Attribut '{cle}' : booléen attendu")
        if type_champ == "texte" and not isinstance(valeur, str):
            raise ValidationMetierError(f"Attribut '{cle}' : texte attendu")
        if type_champ == "liste" and valeur not in champ.get("choix", []):
            raise ValidationMetierError(
                f"Attribut '{cle}' : valeur hors énumération {champ.get('choix')}"
            )
        if type_champ == "reference" and not isinstance(valeur, (str, int)):
            raise ValidationMetierError(f"Attribut '{cle}' : référence (identifiant) attendue")
        if type_champ == "connecteurs":
            normalises[cle] = _connecteurs(cle, valeur)
    return normalises


def _connecteurs(cle: str, valeur) -> list[dict]:
    if not isinstance(valeur, list):
        raise ValidationMetierError(f"Attribut '{cle}' : liste attendue")
    try:
        return [Connecteur.model_validate(c).model_dump() for c in valeur]
    except ValidationError as exc:
        raise ValidationMetierError(f"Attribut '{cle}' : ressource échangeable invalide") from exc


def normaliser_nombre(valeur: float, champ: dict) -> float:
    """Arrondi à `decimales` chiffres puis bornage à [`min`, `max`] du schéma.

    Le bornage clampe plutôt que de rejeter : robuste aussi bien pour une saisie
    utilisateur hors bornes que pour une valeur produite par un algorithme
    (ex. moyenne de zones lors de la résolution d'un chevauchement)."""
    resultat = float(valeur)
    decimales = champ.get("decimales")
    if decimales is not None:
        resultat = round(resultat, decimales)
    mini = champ.get("min")
    if mini is not None:
        resultat = max(mini, resultat)
    maxi = champ.get("max")
    if maxi is not None:
        resultat = min(maxi, resultat)
    return resultat
