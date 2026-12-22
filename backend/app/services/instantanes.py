"""Instantanés d'objets ORM en JSON : toutes les colonnes, sans sélection (une
colonne ajoutée au modèle y entre d'office). Servent aux versions de scénario
et à la restauration des éléments supprimés."""

from datetime import date, datetime


def _valeur(v):
    return v.isoformat() if isinstance(v, (datetime, date)) else v


def en_ligne(objet) -> dict:
    """Toutes les colonnes d'un objet ORM."""
    return {c.key: _valeur(getattr(objet, c.key)) for c in objet.__mapper__.column_attrs}


def depuis_ligne(modele, ligne: dict):
    """Objet ORM reconstitué depuis un instantané, hors session."""
    colonnes = {c.key: c for c in modele.__mapper__.column_attrs}
    valeurs = {}
    for cle, valeur in ligne.items():
        if cle not in colonnes:
            continue  # colonne disparue depuis l'instantané
        type_ = colonnes[cle].columns[0].type
        if isinstance(valeur, str) and getattr(type_, "python_type", None) is datetime:
            valeur = datetime.fromisoformat(valeur)
        valeurs[cle] = valeur
    return modele(**valeurs)
