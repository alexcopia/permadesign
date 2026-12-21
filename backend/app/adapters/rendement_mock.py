"""Mock du module de rendement ERP (spec 11.4) : chaque paramètre est fourni ou
déduit, et la réponse trace exactement les paramètres pris en compte."""

from ..ports.rendement import RendementPort

FACTEURS_KG_M2_AN = {
    "maraichage_intensif": 3.5,
    "permaculture": 2.0,
    "verger": 1.2,
    "prairie": 0.4,
}


class RendementServiceMock(RendementPort):
    async def estimer(self, parametres: dict, projet_id_reference: str | None) -> dict:
        utilises = {}
        surface = parametres.get("surface_m2")
        if surface is not None:
            utilises["surface_m2"] = {"valeur": surface, "origine": "fourni"}
        elif projet_id_reference:
            surface = 25.0  # déduit du projet par le module ERP (mock)
            utilises["surface_m2"] = {"valeur": surface, "origine": f"deduit:{projet_id_reference}"}
        else:
            surface = 10.0
            utilises["surface_m2"] = {"valeur": surface, "origine": "defaut"}

        pratique = parametres.get("pratique_culturale") or "permaculture"
        origine_pratique = "fourni" if parametres.get("pratique_culturale") else "defaut"
        utilises["pratique_culturale"] = {"valeur": pratique, "origine": origine_pratique}

        if parametres.get("plante_ou_guilde"):
            utilises["plante_ou_guilde"] = {
                "valeur": parametres["plante_ou_guilde"],
                "origine": "fourni",
            }
        # Climat et pédologie fournis (cache du terrain) : tracés avec leur
        # origine (estimation du fournisseur ou saisie manuelle).
        for nature in ("climat", "pedologie"):
            if parametres.get(nature):
                v = parametres[nature]
                libelle = v.get("zone") or v.get("unite_typologique")
                utilises[nature] = {"valeur": libelle, "origine": f"fourni:terrain:{v.get('origine')}"}
        if projet_id_reference and not (parametres.get("climat") and parametres.get("pedologie")):
            utilises["pedoclimat"] = {
                "valeur": "limono-argileux océanique",
                "origine": f"deduit:{projet_id_reference}",
            }

        facteur = FACTEURS_KG_M2_AN.get(pratique, 1.5)
        return {
            "valeur": round(surface * facteur, 1),
            "unite": "kg/an",
            "parametres_utilises": utilises,
        }
