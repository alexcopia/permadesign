"""Code court d'un terrain (trigramme / quadrigramme façon ERP, ex. « TLOD » pour
le Tiers-Lieu de l'Orangerie de Danne). Unique : en cas de doublon, un chiffre
est ajouté (TST, TST2, TST3…). Module pur, sans dépendance à la base (utilisé
aussi par la migration 0007)."""

import re
import unicodedata

# Trois ou quatre lettres, éventuellement suivies d'un numéro de doublon.
FORMAT_CODE = re.compile(r"^[A-Z]{3,4}[0-9]*$")

MOTS_VIDES = {
    "LE", "LA", "LES", "DE", "DU", "DES", "ET", "AU", "AUX", "EN", "SUR", "SOUS",
    "UN", "UNE", "POUR", "PAR", "A", "D", "L", "THE", "OF", "AND",
}
VOYELLES = set("AEIOUY")


def _mots(nom: str) -> list[str]:
    """Mots du nom en majuscules sans accents, sans le texte entre parenthèses."""
    sans_parentheses = re.sub(r"\([^)]*\)", " ", nom)
    ascii_ = unicodedata.normalize("NFKD", sans_parentheses).encode("ascii", "ignore").decode()
    return [m for m in re.split(r"[^A-Z]+", ascii_.upper()) if m]


def _consonnes_puis_voyelles(mot: str) -> str:
    """Lettres du mot, consonnes d'abord (« ECO » plutôt que « ECC »)."""
    return "".join(c for c in mot if c not in VOYELLES) + "".join(c for c in mot if c in VOYELLES)


def code_de_base(nom: str) -> str:
    """Trigramme (ou quadrigramme) proposé pour un nom, sans gestion des doublons.

    - 3 mots significatifs ou plus : initiales des 4 premiers (TLOD) ;
    - 2 mots : initiales + consonne suivante du second (Ferme Dupont → FDP) ;
    - 1 mot : initiale + deux consonnes suivantes (test → TST).
    """
    tous = _mots(nom)
    mots = [m for m in tous if m not in MOTS_VIDES] or tous
    if not mots:
        return "TER"
    if len(mots) >= 3:
        return "".join(m[0] for m in mots[:4])
    if len(mots) == 2:
        a, b = mots
        suite = _consonnes_puis_voyelles(b[1:]) + _consonnes_puis_voyelles(a[1:])
        code = a[0] + b[0] + suite[:1]
    else:
        mot = mots[0]
        code = mot[0] + _consonnes_puis_voyelles(mot[1:])[:2]
    return code.ljust(3, "X")


def premier_libre(base: str, existants: set[str]) -> str:
    """`base` s'il est libre, sinon `base` suffixé 2, 3…"""
    pris = {c.upper() for c in existants}
    if base not in pris:
        return base
    n = 2
    while f"{base}{n}" in pris:
        n += 1
    return f"{base}{n}"


def proposer_code(nom: str, existants: set[str]) -> str:
    """Code libre pour `nom` : le code de base, sinon suffixé 2, 3…"""
    return premier_libre(code_de_base(nom), existants)
