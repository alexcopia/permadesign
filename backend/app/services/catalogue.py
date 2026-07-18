from .erreurs import ValidationMetierError

PRIMITIVES_AUTORISEES: dict[str, set[str]] = {
    "guilde": {"point", "cercle", "polygone"},
    "mare": {"cercle", "ellipse", "polygone"},
    "poulailler": {"polygone"},
    "chemin": {"ligne"},
}


def valider_primitive(type_catalogue: str, primitive_geometrique: str, geometrie_type: str) -> None:
    autorisees = PRIMITIVES_AUTORISEES[type_catalogue]
    if primitive_geometrique not in autorisees:
        raise ValidationMetierError(
            f"Le type '{type_catalogue}' n'autorise pas la primitive "
            f"'{primitive_geometrique}' (autorisées : {sorted(autorisees)})"
        )
    if geometrie_type != primitive_geometrique:
        raise ValidationMetierError(
            f"La géométrie de type '{geometrie_type}' ne correspond pas "
            f"à la primitive déclarée '{primitive_geometrique}'"
        )
