"""Mock des ressources liées par l'ERP (spec 10.5). Déterministe d'après la
référence (type d'objet et numéro) : une guilde implantée a son implantation
réelle, ses entretiens et son modèle (PermaGuild) ; un ouvrage ses plans, sa
description de travaux, sa maquette et son avancement (maîtrise d'œuvre) ; un
composant son produit… Liens fictifs (domaines .example). Variable
d'environnement PERMADESIGN_ERP=indisponible : ERP injoignable."""

import os

from ..ports.ressources_erp import ErpIndisponible, RessourcesErpPort

ERP = "https://erp.permacopia.example"
PERMAGUILD = "https://permaguild.permacopia.example"


def _ressources(reference: str) -> list[dict]:
    type_objet, _, numero = reference.partition(":")
    n = int(numero) if numero.isdigit() else 0

    def r(cle, nature, libelle, application, lien, etat=None):
        return {
            "id": f"{reference}/{cle}",
            "nature": nature,
            "libelle": libelle,
            "application": application,
            "lien": lien,
            "etat": etat,
        }

    if type_objet == "guild_implantation":
        return [
            r("implantation", "implantation", "Implantation réelle", "PermaGuild",
              f"{PERMAGUILD}/implantations/{n}", "Plantée"),
            r("entretiens", "entretien", "Entretiens", "PermaGuild",
              f"{PERMAGUILD}/implantations/{n}/entretiens", f"{n % 5 + 1} entretien(s)"),
            r("modele", "modele", "Modèle de guilde", "Référentiel PermaGuild",
              f"{PERMAGUILD}/referentiel/guildes/{n % 7 + 1}"),
        ]
    if type_objet == "work":
        maquette = (
            r("maquette", "maquette", "Maquette IFC", "Visionneuse BIM", f"{ERP}/bim/{n}.ifc")
            if n % 2
            else r("maquette", "maquette", "Modèle SketchUp", "SketchUp Viewer", f"{ERP}/sketchup/{n}.skp")
        )
        return [
            r("plans", "plans", "Plans d'exécution", "GED ERP", f"{ERP}/ged/ouvrages/{n}/plans", f"indice {'ABC'[n % 3]}"),
            r("travaux", "travaux", "Description des travaux", "ERP", f"{ERP}/ouvrages/{n}/travaux"),
            maquette,
            r("realisation", "realisation", "Avancement", "Suivi MOE", f"{ERP}/ouvrages/{n}/suivi",
              ("À lancer", "En cours · 40 %", "Réceptionné")[n % 3]),
        ]
    if type_objet == "component":
        return [
            r("produit", "produit", "Produit", "Catalogue ERP", f"{ERP}/catalogue/{n}", "Disponible"),
            r("notice", "plans", "Notice de montage", "GED ERP", f"{ERP}/ged/composants/{n}/notice"),
        ]
    # Autres objets (zones, éléments libres…) : plans pour certains seulement.
    if n % 2 == 0:
        return [r("plans", "plans", "Plan de zone", "GED ERP", f"{ERP}/ged/objets/{n}/plan")]
    return []


class RessourcesErpMock(RessourcesErpPort):
    def _verifier(self) -> None:
        if os.environ.get("PERMADESIGN_ERP") == "indisponible":
            raise ErpIndisponible("ERP injoignable (mock)")

    def ressources(self, references: list[str]) -> dict[str, list[dict]]:
        self._verifier()
        return {ref: _ressources(ref) for ref in references}

    def detail(self, reference: str, ressource_id: str) -> dict:
        self._verifier()
        ressource = next((r for r in _ressources(reference) if r["id"] == ressource_id), None)
        if ressource is None:
            raise KeyError(ressource_id)
        details = {
            "implantation": [("Plantée le", "12 mars 2026"), ("Relevé GPS", "± 0,5 m")],
            "entretien": [("Dernier entretien", "Paillage, 4 déc. 2026"), ("Prochain", "Taille d'hiver")],
            "modele": [("Strates", "canopée, arbustive, herbacée, couvre-sol"), ("Révision", "2")],
            "plans": [("Format", "PDF A1"), ("Révision", ressource.get("etat") or "A")],
            "travaux": [("Lot", "Terrassement / VRD"), ("Entreprise", "à désigner")],
            "maquette": [("Format", ressource["lien"].rsplit(".", 1)[-1].upper()), ("Auteur", "Bureau d'études")],
            "realisation": [("État", ressource.get("etat") or "—"), ("Maîtrise d'œuvre", "Permacopia")],
            "produit": [("Référence", f"CAT-{reference.partition(':')[2]}"), ("Prix indicatif", "1 250 € HT")],
        }.get(ressource["nature"], [])
        return {**ressource, "details": [{"libelle": l, "valeur": v} for l, v in details]}
