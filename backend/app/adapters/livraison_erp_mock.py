"""Mock de la livraison à l'ERP : étapes de la loi MOP (l'ERP réel peut suivre
un processus BIM ou une méthode permacole), indices de révision A, B, C… par
scénario et étape, références d'objets ERP factices typées « type_objet:id »
comme les identifiants de l'écosystème (cf. 03_ERP_guild_API : une guilde
livrée devient une GuildImplantation). État en mémoire (perdu au redémarrage)."""

import itertools
import string
from collections import Counter

from ..ports.livraison_erp import LivraisonErpPort

ETAPES = [
    ("ESQ", "Esquisse"),
    ("APS", "Avant-projet sommaire"),
    ("APD", "Avant-projet définitif"),
    ("PRO", "Projet"),
    ("DCE", "Dossier de consultation des entreprises"),
    ("EXE", "Études d'exécution"),
    ("DOE", "Dossier des ouvrages exécutés (récolement)"),
]

# Catégorie ERP de l'élément → type d'objet ERP.
TYPES_OBJET_ERP = {
    "GLD": "guild_implantation",
    "WRK": "work",
    "CMP": "component",
    "ELT": "element",
    "GNR": "generic",
}


class LivraisonErpMock(LivraisonErpPort):
    def __init__(self) -> None:
        # Au-delà des identifiants du mock PermaGuild (101…) : pas de collision.
        self._compteur = itertools.count(1001)
        self._livrables = itertools.count(1)
        self._revisions: Counter[tuple[int, str]] = Counter()

    def etapes(self, terrain: dict) -> list[dict]:
        return [{"id": id_, "libelle": libelle} for id_, libelle in ETAPES]

    def livrer(self, livrable: dict) -> dict:
        etape_id = livrable["etape_id"]
        libelle = dict(ETAPES).get(etape_id, etape_id)
        cle = (livrable["scenario"]["id"], etape_id)
        indice = string.ascii_uppercase[self._revisions[cle] % 26]
        self._revisions[cle] += 1
        references = {
            e["id"]: f"{TYPES_OBJET_ERP.get(e['categorie_erp'], 'object')}:{next(self._compteur)}"
            for e in livrable["modele"]["elements"]
            # Un élément déjà lié (ex. guilde implantée importée) garde son objet.
            if not e.get("reference_externe")
        }
        return {
            "livrable_id": f"livrable:{next(self._livrables)}",
            "etape_id": etape_id,
            "etape_libelle": libelle,
            "indice": indice,
            "references": references,
        }
