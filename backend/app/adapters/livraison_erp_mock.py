"""Mock de la livraison à l'ERP : habitats fictifs, indices de révision A, B, C… par
scénario et habitat, références d'objets ERP factices typées « type_objet:id »
comme les identifiants de l'écosystème (cf. 03_ERP_guild_API : une guilde
livrée devient une GuildImplantation). État en mémoire (perdu au redémarrage)."""

import itertools
import string
from collections import Counter

from ..ports.livraison_erp import LivraisonErpPort

# Dit à l'écran que rien ne part : l'export simulé ressemble sinon au vrai.
HABITATS = [
    ("simulation-1", "Simulation, rien n'est envoyé · Les Restanques"),
    ("simulation-2", "Simulation, rien n'est envoyé · La Combe"),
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

    def habitats(self, designer: str) -> list[dict]:
        return [{"id": id_, "libelle": libelle} for id_, libelle in HABITATS]

    def livrer(self, livrable: dict, designer: str) -> dict:
        habitat_id = livrable["habitat_id"]
        cle = (livrable["scenario"]["id"], habitat_id)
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
            "habitat_id": habitat_id,
            "habitat_libelle": dict(HABITATS).get(habitat_id, habitat_id),
            "indice": indice,
            "references": references,
        }
